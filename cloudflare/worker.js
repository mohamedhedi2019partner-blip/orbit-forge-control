const MODEL="@cf/zai-org/glm-4.7-flash";
const DAILY_TASK_LIMIT=20,MAX_PROMPT_CHARS=3000,MAX_OUTPUT_TOKENS=768;
const ALLOWED_ORIGINS=new Set(["https://orbit-forge-control.vercel.app",  "https://orbit-forge-control-hgewt50bo-mohamedhedi2019partner-7493.vercel.app",
"https://orbit-forge-control-qnfx267te-mohamedhedi2019partner-7493.vercel.app","https://orbit-forge-control-git-main-mohamedhedi2019partner-7493.vercel.app","https://id-preview--4cd48d14-ed04-4cac-adb0-92a19a3ad6f7.lovable.app"]);
function json(data,status=200,origin=""){const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin"};if(origin&&ALLOWED_ORIGINS.has(origin)){headers["Access-Control-Allow-Origin"]=origin;headers["Access-Control-Allow-Methods"]="POST, OPTIONS, GET";headers["Access-Control-Allow-Headers"]="Content-Type, Authorization";}return new Response(JSON.stringify(data),{status,headers});}
export function extractText(value,depth=0){
 if(depth>12||value==null)return "";
 if(typeof value==="string"){
  const t=value.trim();
  if((t.startsWith("{")&&t.endsWith("}"))||(t.startsWith("[")&&t.endsWith("]"))){try{return extractText(JSON.parse(t),depth+1);}catch{}}
  return value;
 }
 if(Array.isArray(value))return value.map(v=>extractText(v,depth+1)).filter(t=>t.trim()).join("\n");
 if(typeof value==="object"){
  const candidates=[
   value.response,value.generated_text,value.output_text,value.text,value.content,value.answer,value.result,
   value.choices?.[0]?.message?.content,value.choices?.[0]?.text,value.choices?.[0]?.message?.text,
   value.output?.[0]?.content,value.output?.[0]?.text,value.message?.content,
   value.result?.response,value.result?.text
  ];
  for(const candidate of candidates){if(candidate==null)continue;const t=extractText(candidate,depth+1);if(t.trim())return t;}
  if(Array.isArray(value.content))return extractText(value.content,depth+1);
 }
 return "";
}
export function cleanText(result){
 let s=extractText(result)
  .replace(/[\u200B-\u200D\uFEFF]/g,"")
  .replace(/\\n/g,"\n").replace(/\\r/g,"\r").replace(/\\t/g," ")
  .replace(/\\\\([*_#>])/g,"$1").replace(/\*\*/g,"").replace(/\*/g,"")
  .replace(/[ \t]+/g," ").replace(/\r\n/g,"\n").trim();
 return s.split("\n").map(line=>line.trim()).filter(Boolean).join("\n").slice(0,5000);
}
export function parseUsageCounter(raw) {
 if (raw === null || raw === undefined) return 0;
 const value = Number(raw);
 return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
export function looksCorrupt(s){
 if(!s||s.length<3)return true;
 const lines=s.split("\n").filter(Boolean),counts=new Map();
 for(const line of lines){const k=line.toLowerCase().replace(/[0-9.:-]/g,"").trim();if(k.length>8)counts.set(k,(counts.get(k)||0)+1);}
 if([...counts.values()].some(n=>n>=3))return true;
 const chars=s.replace(/\s/g,"").length,unique=new Set(s.toLowerCase().replace(/\s/g,"")).size;
 if(chars>240&&unique/chars<0.07)return true;
 return false;
}
export default{async fetch(request,env){
 const url=new URL(request.url),origin=request.headers.get("Origin")||"";
 if(request.method==="OPTIONS"){if(!ALLOWED_ORIGINS.has(origin))return new Response(null,{status:403});return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS, GET","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Max-Age":"86400","Vary":"Origin"}});}
 if(origin&&!ALLOWED_ORIGINS.has(origin))return json({error:"Origin not allowed"},403,origin);
 if(url.pathname==="/health"&&request.method==="GET")return json({status:"ready",engine:"Cloudflare Workers AI",model:MODEL,agents:["planner","specialist","reviewer","coordinator"],dailyTaskLimit:DAILY_TASK_LIMIT,maxOutputTokensPerAgent:MAX_OUTPUT_TOKENS,paidProvidersEnabled:false},200,origin);
 if(url.pathname!=="/run"||request.method!=="POST")return json({error:"Not found"},404,origin);
 const authorization=request.headers.get("Authorization")||"";
 if(!authorization.startsWith("Bearer "))return json({error:"A signed-in Supabase session is required."},401,origin);
 const authResponse=await fetch(env.SUPABASE_URL+"/auth/v1/user",{headers:{"apikey":env.SUPABASE_ANON_KEY,"Authorization":authorization}});
 if(!authResponse.ok)return json({error:"Session expired or invalid. Sign in again."},401,origin);
 const user=await authResponse.json();if(!user?.id)return json({error:"Unable to verify account."},401,origin);
 const contentLength=Number(request.headers.get("Content-Length")||"0");
 if(Number.isFinite(contentLength)&&contentLength>12000)return json({error:"Request body is too large."},413,origin);
 let body;try{body=await request.json();}catch{return json({error:"Invalid JSON body."},400,origin);}
 const prompt=typeof body?.prompt==="string"?body.prompt.trim():"";
 if(!prompt||prompt.length>MAX_PROMPT_CHARS)return json({error:"Task must contain 1 to "+MAX_PROMPT_CHARS+" characters."},400,origin);
 const day=new Date().toISOString().slice(0,10),usageKey="orbit-forge-ai:daily:"+day,userUsageKey=usageKey+":user:"+user.id;
 const [globalRaw,userRaw]=await Promise.all([env.USAGE_KV.get(usageKey),env.USAGE_KV.get(userUsageKey)]);
 const globalUsed=parseUsageCounter(globalRaw),userUsed=parseUsageCounter(userRaw);
 if(globalUsed===null||userUsed===null)return json({error:"Usage protection is temporarily unavailable. Please try again later."},503,origin);
 if(globalUsed>=DAILY_TASK_LIMIT||userUsed>=10)return json({error:"The free daily safety limit has been reached. It resets at 00:00 UTC.",dailyLimit:DAILY_TASK_LIMIT,used:userUsed},429,origin);
 
 let retryCount=0;
 const runAgent=async(name,instruction,context,minChars=12)=>{
  let lastError;
  for(let attempt=0;attempt<2;attempt++){
   try{
    const taskPrompt=attempt===0?prompt:prompt+"\n\nGive one direct, complete answer. Avoid repetition and do not return an empty response.";
    const result=await env.AI.run(MODEL,{
     messages:[
      {role:"system",content:"You are the "+name+" in a four-stage workflow. ROLE INSTRUCTION: "+instruction+" STRICT OUTPUT RULES: Answer only your assigned task. Never repeat SUCCESS CRITERIA, user instructions, previous stage labels, or another stage's text. No templates, duplicate lines, JSON, or decorative symbols. Use natural, readable Arabic when the user writes Arabic. Return complete content."},
      {role:"user",content:"USER TASK:\n"+taskPrompt+"\n\nCONTEXT FROM EARLIER STAGES (reference only; do not copy):\n"+(context||"None")}
     ],
     max_tokens:MAX_OUTPUT_TOKENS,
     temperature:attempt===0?0.2:0.35,
     top_p:0.85
    });
    const text=cleanText(result);
    if(text.length<minChars||looksCorrupt(text))throw new Error(name+" returned empty, repetitive, or malformed text.");
    if(attempt>0)retryCount++;
    return text;
   }catch(error){lastError=error;}
  }
  throw new Error(name+" failed after one retry: "+String(lastError?.message||lastError||"invalid model output").slice(0,180));
 };

 try{
  const planner=await runAgent("Planner","Give a plan in at most 3 short bullet points. Do not write generic success criteria.", "",20);
  const specialist=await runAgent("Specialist","Do the task and provide the actual requested answer in complete sentences. Do not describe the plan or your role.",planner,12);
  const reviewer=await runAgent("Reviewer","Check the specialist answer. Return either 'مقبول' or at most 2 specific corrections. Do not restate the answer.", "Answer to review:\n"+specialist,2);
  let final;try{final=await runAgent("Coordinator","Produce the complete final answer for the user, once only. Use the Specialist answer and apply only necessary Reviewer corrections. Do not include stage names, plans, criteria, or repeated content.", "Specialist answer:\n"+specialist+"\nReviewer notes:\n"+reviewer,3);}catch{final=specialist;}
  await env.USAGE_KV.put(usageKey,String(globalUsed+1),{expirationTtl:172800});await env.USAGE_KV.put(userUsageKey,String(userUsed+1),{expirationTtl:172800});
  return json({success:true,engine:"Cloudflare Workers AI",model:MODEL,taskId:crypto.randomUUID(),agents:[{name:"Planner",result:planner},{name:"Specialist",result:specialist},{name:"Reviewer",result:reviewer},{name:"Coordinator",result:final}],final,usage:{agentCalls:4,maxOutputTokensPerAgent:MAX_OUTPUT_TOKENS,dailyTaskLimit:DAILY_TASK_LIMIT,dailyTasksUsed:globalUsed+1,freeAllocationGuard:"No Gemini, Manus, or paid external provider calls.",retryAttempts:retryCount}},200,origin);
 }catch(error){const incidentId=crypto.randomUUID();console.error("AI workflow failed",{incidentId,message:String(error?.message||"unknown").slice(0,120)});return json({success:false,error:"The AI task could not be completed. Please try again later.",incidentId,usage:{dailyTasksUsed:globalUsed,dailyTaskLimit:DAILY_TASK_LIMIT}},502,origin);}
}};