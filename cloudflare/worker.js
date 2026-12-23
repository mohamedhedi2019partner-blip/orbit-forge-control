import { DurableObject } from "cloudflare:workers";
import { runRepositoryRepair } from "./repair-agent.js";
const MODEL="@cf/google/gemma-4-26b-a4b-it";
const DAILY_TASK_LIMIT=20,DAILY_USER_TASK_LIMIT=10,MAX_PROMPT_CHARS=3000,MAX_OUTPUT_TOKENS=1024,RETRY_OUTPUT_TOKENS=4096;
const ALLOWED_ORIGINS=new Set(["https://orbit-forge-control.vercel.app","https://orbit-forge-control-git-stag-a4a106-mohamedhedi2019partner-7493.vercel.app",  "https://orbit-forge-control-hgewt50bo-mohamedhedi2019partner-7493.vercel.app",
"https://orbit-forge-control-qnfx267te-mohamedhedi2019partner-7493.vercel.app","https://orbit-forge-control-git-main-mohamedhedi2019partner-7493.vercel.app","https://orbit-forge-control-9lz38euvn-mohamedhedi2019partner-7493.vercel.app","https://id-preview--4cd48d14-ed04-4cac-adb0-92a19a3ad6f7.lovable.app"]);
function isAllowedOrigin(origin){return ALLOWED_ORIGINS.has(origin)||/^https:\/\/orbit-forge-control-[a-z0-9-]+-mohamedhedi2019partner-7493\.vercel\.app$/i.test(origin||"");}
function json(data,status=200,origin=""){const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin"};if(origin&&isAllowedOrigin(origin)){headers["Access-Control-Allow-Origin"]=origin;headers["Access-Control-Allow-Methods"]="POST, OPTIONS, GET";headers["Access-Control-Allow-Headers"]="Content-Type, Authorization";}return new Response(JSON.stringify(data),{status,headers});}

export const AGENT_DIRECTORY = [
 {id:"planner",name:"Planner",purpose:"تحليل الطلب وتقسيمه إلى خطة قصيرة قابلة للتنفيذ.",capabilities:["فهم المطلوب","تحديد الخطوات والأولويات","تحديد معايير النجاح"]},
 {id:"specialist",name:"Specialist",purpose:"تنفيذ الجزء الأساسي من المهمة اعتمادًا على الخطة.",capabilities:["حل المهمة","إنتاج المحتوى أو الحل التقني","تصحيح النتائج غير الصحيحة"]},
 {id:"reviewer",name:"Reviewer",purpose:"مراجعة الحل والتحقق من الدقة والالتزام بالطلب.",capabilities:["التحقق من الحسابات","فحص اللغة والمتطلبات","رفض الإجابات الناقصة أو غير الصحيحة"]},
 {id:"coordinator",name:"Coordinator",purpose:"تنسيق المخرجات وإنتاج النتيجة النهائية للمستخدم.",capabilities:["دمج نتائج المراحل","التحقق النهائي","صياغة الإجابة النهائية"]}
];
export function getDiscoveryPayload(path){
 const base={service:"Orbit Forge AI",version:"1.0.0",engine:"Cloudflare Workers AI",model:MODEL,sharedModel:true,paidProvidersEnabled:false};
 if(path==="/")return {...base,description:"واجهة API لفريق Orbit Forge متعدد الأدوار.",endpoints:{health:"/health",agents:"/agents",capabilities:"/capabilities",manifest:"/manifest",openapi:"/openapi.json",run:"/run",repair:"/repair"},documentation:"/openapi.json"};
 if(path==="/agents")return {...base,agents:AGENT_DIRECTORY};
 if(path==="/capabilities")return {...base,capabilities:[
  {id:"task_planning",description:"تقسيم الطلب إلى خطوات قصيرة.",agent:"planner"},
  {id:"task_execution",description:"تنفيذ المهمة وإنتاج الحل.",agent:"specialist"},
  {id:"quality_review",description:"التحقق من الدقة واللغة والمتطلبات.",agent:"reviewer"},
  {id:"final_coordination",description:"دمج المخرجات وصياغة النتيجة.",agent:"coordinator"},
  {id:"guarded_repository_repair",description:"اقتراح تعديل محدود في فرع Git مستقل، ثم انتظار نجاح CI لفتح Draft PR.",agent:"repair-agent",requiresAuthentication:true}
 ],limits:{dailyProjectTasks:DAILY_TASK_LIMIT,dailyTasksPerUser:DAILY_USER_TASK_LIMIT,defaultOutputTokensPerAgent:MAX_OUTPUT_TOKENS,maxOutputTokensPerAgent:RETRY_OUTPUT_TOKENS},providers:{active:["cloudflare_workers_ai"],inactive:["claude","manus"]}};
 if(path==="/manifest")return {...base,manifest_version:"1.0",name:"Orbit Forge AI Worker",description:"Public, read-only discovery manifest for the Orbit Forge staging API.",endpoints:{health:{method:"GET",path:"/health"},agents:{method:"GET",path:"/agents"},capabilities:{method:"GET",path:"/capabilities"},manifest:{method:"GET",path:"/manifest"},openapi:{method:"GET",path:"/openapi.json"},run:{method:"POST",path:"/run",authentication:"Supabase Bearer session"},repair:{method:"POST",path:"/repair",authentication:"Supabase Bearer session"}}};
 if(path==="/openapi.json")return {openapi:"3.1.0",info:{title:"Orbit Forge AI Worker API",version:"1.0.0",description:"Read-only discovery endpoints are public. Task execution and repository repair require a valid Supabase Bearer session."},paths:{
  "/":{get:{summary:"Service discovery",responses:{"200":{description:"Service metadata and endpoint links"}}}},
  "/health":{get:{summary:"Worker health and model limits",responses:{"200":{description:"Worker health"}}}},
  "/agents":{get:{summary:"List workflow agents and their capabilities",responses:{"200":{description:"Agent directory"}}}},
  "/capabilities":{get:{summary:"List supported workflow capabilities",responses:{"200":{description:"Capability directory"}}}},
  "/manifest":{get:{summary:"Read API discovery manifest",responses:{"200":{description:"API manifest"}}}},
  "/run":{post:{summary:"Run the four-stage AI workflow",security:[{SupabaseBearer:[]}],responses:{"200":{description:"Workflow result"},"401":{description:"Authentication required"}}}},
  "/repair":{post:{summary:"Create a guarded repair branch",security:[{SupabaseBearer:[]}],responses:{"200":{description:"Repair branch result"},"401":{description:"Authentication required"},"422":{description:"Repair rejected"}}}}
 },components:{securitySchemes:{SupabaseBearer:{type:"http",scheme:"bearer",bearerFormat:"Supabase access token"}}}};
 return null;
}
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
  .replace(/\\\\([*_#>])/g,"$1").replace(/\*\*/g,"")
  .replace(/[ \t]+/g," ").replace(/\r\n/g,"\n").trim();
 return s.split("\n").map(line=>line.trim()).filter(Boolean).join("\n").slice(0,5000);
}
export function parseUsageCounter(raw) {
 if (raw === null || raw === undefined) return 0;
 const value = Number(raw);
 return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function safeDiagnosticValue(value,max=120){
 if(value===undefined||value===null)return undefined;
 return String(value).replace(/(?:Bearer\s+)[A-Za-z0-9._~+\/-]+=*/gi,"Bearer [redacted]")
  .replace(/(?:api[_-]?key|token|secret|authorization)\s*[:=]\s*[^\s,;]+/gi,"[redacted]")
  .replace(/https?:\/\/[^\s]+/g,"[url]")
  .replace(/[\r\n\t]+/g," ").trim().slice(0,max);
}
export function getAiErrorDiagnostic(error,agent,attempt){
 const source=error&&typeof error==="object"?error:{};
 const response=source.response&&typeof source.response==="object"?source.response:{};
 const status=source.status??source.statusCode??response.status;
 const code=source.code??source.error?.code??source.data?.code;
 const requestId=source.requestId??source.request_id??source.cfRequestId??response.headers?.get?.("cf-ray")??response.headers?.get?.("x-request-id");
 const message=safeDiagnosticValue(source.message??source.error?.message??error,180)||"Unknown AI provider error";
 return {
  agent:String(agent||"unknown").slice(0,32),
  attempt:Number(attempt)||1,
  errorName:safeDiagnosticValue(source.name||"Error",40),
  message,
  ...(Number.isFinite(Number(status))?{status:Number(status)}:{}),
  ...(code!==undefined?{code:safeDiagnosticValue(code,60)}:{}),
  ...(requestId!==undefined?{requestId:safeDiagnosticValue(requestId,80)}:{})
 };
}
export function getWorkflowFailure(error,stage,aiDiagnostic){
 const detail=safeDiagnosticValue(error?.message||error||"unknown",240);
 return {failureStage:stage,detail,...(aiDiagnostic?{aiDiagnostic}:{})};
}
export const SPECIALIST_INSTRUCTION = "Complete the user's task directly and satisfy every explicit deliverable. If the user requests a specific language, dialect, or tone, use that exact variety throughout the requested deliverable. When Tunisian Arabic is requested, write natural everyday Tunisian dialect (Derja), not Modern Standard Arabic or formal pan-Arabic. Prefer genuinely Tunisian wording and sentence structure; for example, use natural forms such as \"نأكدولك طلبك\" and \"المجموع الكل\" where appropriate. Do not merely add a Tunisian greeting to an otherwise formal Arabic message. Keep calculations and factual details precise. Preserve every explicit format constraint, including an exact requested number of sentences. Do not describe your plan or role.";
export const REVIEWER_INSTRUCTION = "Evaluate every explicit deliverable in the original task against the Specialist answer. Do not independently override arithmetic: the Worker validates requested arithmetic deterministically. Check that each requested item is present, factually correct apart from arithmetic already validated by the Worker, and uses the requested language or tone. When the user explicitly requests Tunisian Arabic (Derja), perform a separate dialect-compliance check on the actual customer-facing message, not just its greeting: assess the sentence structure, vocabulary, and register throughout. Reject a message that is mainly Modern Standard Arabic or formal pan-Arabic even if it contains one Tunisian word or greeting. Treat formal constructions such as \"نرجو تأكيد الدفع\", \"يرجى التأكيد\", and \"نرجو منكم\" as evidence of formal register when used as the message's ordinary wording; do not reject solely for one word if the full message is clearly natural Derja. The phrases «نفسّر الحساب هكّا» and «نحسبوها هكّا» are natural Tunisian Derja, not formal Arabic. A numbered list is formatting only and is never evidence that the language is formal. Do not cite either phrase or list numbering as proof of dialect failure. If the message is not natural Tunisian Derja, return REJECTED: followed by the exact phrase that is too formal and a brief explanation. Prefer natural everyday Tunisian phrasing, for example \"عسلامة، نأكدولك طلبك... والمجموع الكل 56 دينار. كان كل شي صحيح، أكّدلي باش نثبتولك الطلب. يعطيك الصحة!\". ACCEPT only when all explicit requirements are materially satisfied. When a task requests an exact number of points, bullets, or tips, count the actual numbered or bulleted entries; do not split one entry into multiple tips merely because its sentence contains a supporting detail or a compound phrase. Do not require every point to contain only one clause unless the user explicitly says so. Arithmetic correctness is checked by the Worker; never invent or report an arithmetic error based on a calculation already validated by the Worker. Do not reject for stylistic preference, for details the user did not provide, or merely because the answer explains its calculation. Do not label an answer a different topic solely because it uses a grammatical variation, a synonym, a natural paraphrase, or a closely related wording; judge whether the actual requested outcome is materially delivered. For example, an answer that organizes a person's day as a daily schedule does address a request to organize their day; do not misread this as a request for a discussion about the day. If wording is ambiguous but the answer plausibly fulfills the request, accept it rather than inventing a narrower interpretation. REJECT only when you can identify a concrete factual error or a clearly missing explicit requirement. Return exactly ACCEPTED if all checks pass; otherwise return REJECTED: followed by the specific unmet requirement and brief evidence. Do not invent requirements or missing facts.";
function evaluateArithmeticExpression(source){
 let input=String(source||"").replace(/\$\$?/g,"").replace(/\\+\(/g,"").replace(/\\+\)/g,"").replace(/\\+times\b/gi,"×").replace(/\\+div\b/gi,"÷").replace(/\\+cdot\b/gi,"×").replace(/\btimes\b/gi,"×").replace(/imes/gi,"×").replace(/[²³]/g,ch=>ch==="²"?"^2":"^3").replace(/\s+/g,"");
 if(!input)return null;
 const tokens=input.match(/(?:\d+(?:\.\d+)?|\.\d+|[()+\-*/×÷xX^])/g);
 if(!tokens||tokens.join("")!==input)return null;
 const normalized=tokens.map(token=>/[×xX]/.test(token)?"*":token==="÷"?"/":token);
 let index=0;
 const primary=()=>{
  const token=normalized[index];
  if(token==="("){index++;const value=expression();if(normalized[index]!==")")throw new Error("unclosed");index++;return value;}
  if(typeof token==="string"&&/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(token)){index++;return Number(token);}
  throw new Error("invalid");
 };
 const power=()=>{let value=primary();if(normalized[index]==="^"){index++;value=value**unary();}return value;};
 const unary=()=>{const token=normalized[index];if(token==="+"||token==="-"){index++;const value=unary();return token==="-"?-value:value;}return power();};
 const term=()=>{let value=unary();while(normalized[index]==="*"||normalized[index]==="/"){const op=normalized[index++],right=unary();if(op==="/"&&right===0)throw new Error("division_by_zero");value=op==="*"?value*right:value/right;}return value;};
 const expression=()=>{let value=term();while(normalized[index]==="+"||normalized[index]==="-"){const op=normalized[index++],right=term();value=op==="+"?value+right:value-right;}return value;};
 try{const value=expression();return index===normalized.length&&Number.isFinite(value)?value:null;}catch{return null;}
}
export function getArithmeticFailure(answer,taskPrompt=""){
 const firstError=findArithmeticErrors(answer)[0];
 if(firstError)return {equation:firstError.equation,expected:firstError.expected,reported:firstError.reported,message:"Arithmetic verification failed. "+firstError.equation+" (calculated "+firstError.expected+", reported "+firstError.reported+")."};
 const expressions=String(taskPrompt||"").match(/\d+(?:\s*(?:[×xX*]|÷|\/|\+|-)\s*\d+){1,5}/g)||[];
 const normalizedAnswer=String(answer||"").replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g,".");
 const numericTokens=normalizedAnswer.match(/(?:\d+(?:\.\d+)?|\.\d+)/g)||[];
 for(const equation of expressions){
  const expected=evaluateArithmeticExpression(equation);
  if(expected===null)continue;
  if(!numericTokens.includes(String(expected))){
   return {equation,expected,reported:null,message:"Arithmetic verification failed. "+equation+" (calculated "+expected+", but the answer did not state this result)."};
  }
 }
 return null;
}

export function maskArithmeticForReviewer(text,taskPrompt,maskResults=false){
 let masked=String(text||"");
 const expressions=String(taskPrompt||"").match(/\d+(?:\s*(?:[×xX*]|÷|\/|\+|-)\s*\d+){1,5}/g)||[];
 for(const equation of expressions){
  const expected=evaluateArithmeticExpression(equation);
  masked=masked.split(equation).join("[عملية حسابية يتحقق منها النظام آلياً]");
  if(maskResults&&expected!==null){
   const result=String(expected);
   masked=masked.replace(new RegExp("(^|[^\\d.])"+result.replace(".","\\.")+"(?!\\d|\\.\\d)","g"),"$1[نتيجة حسابية متحقق منها]");
  }
 }
 return masked;
}

export function maskSentenceCountRequirementForReviewer(text){
 return String(text||"")
  .replace(/\b(?:exactly\s+)?\d+\s+sentences?\b/gi,"[sentence count checked automatically]")
  .replace(/\b(?:in\s+)?(?:one|two|three|four|five)\s+sentences?\b/gi,"[sentence count checked automatically]")
  .replace(/جملة واحدة|جملتين|ثلاث جمل|ثلاثة جمل|أربع جمل|أربعة جمل|خمسة جمل/g,"[عدد الجمل متحقق منه آلياً]");
}
export function buildReviewerTask(task,answer){
 return "Original user task (arithmetic and sentence-count requirements redacted; Worker validates both):\n"+String(task||"")+"\n\nAnswer to review (numeric claims redacted; explanatory wording preserved):\n"+String(answer||"")+"\n\nThe Worker validates all requested arithmetic and the exact sentence count. Numeric values and calculation expressions may appear as [عدد] or [عملية حسابية]. Do not infer that an explanation is missing because its numbers are redacted. Check whether explanatory wording is present, and review only the remaining explicit requirements such as language and dialect.";
}

export function maskArithmeticClaimsForReviewer(text){
 return String(text||"").split(/(?<=[.!؟])|\n/).map(sentence=>{
  const hasSymbolicCalculation=/\d+\s*(?:[×xX*÷/=+\-])\s*\d+/.test(sentence);
  const hasVerbalCalculation=/\d+\s+(?:في|ضرب|مضروب\s+في)\s+\d+/u.test(sentence);
  if(!hasSymbolicCalculation&&!hasVerbalCalculation)return sentence;
  return sentence
   .replace(/\d+(?:[.,]\d+)?/g,"[عدد]")
   .replace(/\[عدد\]\s*(?:[×xX*÷/=+\-])\s*\[عدد\]/g,"[عملية حسابية]")
   .replace(/\[عدد\]\s+(?:في|ضرب|مضروب\s+في)\s+\[عدد\]/gu,"[عملية حسابية]");
 }).join("");
}

export function getRequestedSentenceCount(taskPrompt){
 const prompt=String(taskPrompt||"").toLowerCase();
 const numeric=prompt.match(/(?:exactly\s+|in\s+)?(\d+)\s+sentences?\b/);
 if(numeric)return Number(numeric[1]);
 const words=[["جملة واحدة",1],["جملتين",2],["ثلاث جمل",3],["ثلاثة جمل",3],["أربع جمل",4],["أربعة جمل",4],["خمسة جمل",5]];
 for(const [phrase,count] of words)if(prompt.includes(phrase))return count;
 return null;
}
export function countSentences(answer){
 const text=String(answer||"").trim();
 if(!text)return 0;
 const endings=text.match(/[.!؟]+(?=\s|$)/g);
 return endings?endings.length:1;
}
export function getSentenceCountFailure(answer,taskPrompt=""){
 const required=getRequestedSentenceCount(taskPrompt);
 if(required===null)return null;
 const actual=countSentences(answer);
 return actual===required?null:{required,actual,message:"The answer must contain exactly "+required+" sentences, but it contains "+actual+"."};
}

export function findArithmeticErrors(answer){
 const errors=[];
 const stripUnit=(value)=>value.replace(/\s*(?:سم|cm|mm|m|متر)(?:²|2)?\s*$/i,"").trim();
 for(const rawLine of String(answer||"").split(/\r?\n/)){
  const line=rawLine.replace(/^\s*(?:(?:[-*•])\s+|\d+[.)]\s+)/,"").trim();
  const parts=line.split("=");
  if(parts.length<2)continue;
  for(let index=0;index<parts.length-1;index++){
   const left=evaluateArithmeticExpression(stripUnit(parts[index]));
   const right=evaluateArithmeticExpression(stripUnit(parts[index+1]));
   if(left===null||right===null)continue;
   const tolerance=1e-9*Math.max(1,Math.abs(left),Math.abs(right));
   if(Math.abs(left-right)>tolerance){
    errors.push({equation:line.slice(0,180),expected:left,reported:right});
    break;
   }
  }
 }
 return errors;
}

export function isReviewApproved(s){
 const verdict=String(s||"").trim();
 return /^(?:ACCEPTED|مقبول)[.!؟،:]?$/i.test(verdict);
}
export function isSentenceCountOnlyRejection(s){
 const verdict=String(s||"").trim();
 if(!/^(?:REJECTED|مرفوض)[:：]/i.test(verdict))return false;
 const body=verdict.replace(/^(?:REJECTED|مرفوض)[:：]\\s*/i,"");
 const sentenceCount=/(?:sentence\\s*count|sentences?|جملة|جملتين|عدد\\s+الجمل)/i.test(body);
 const other=/(dialect|tunisian|derja|language|missing|omit|incomplete|format|tone|arithmetic|calculation|math|incorrect|wrong|requirement|requested item|لهجة|لغة|ناقص|مفقود|حساب|خطأ)/i.test(body);
 return sentenceCount&&!other;
}
export function isUnrequestedDialectOnlyRejection(verdict, task){
 const value=String(verdict||"").trim();
 if(!/^(?:REJECTED|مرفوض)[:：]/i.test(value))return false;
 const body=value.replace(/^(?:REJECTED|مرفوض)[:：]\s*/i,"");
 const dialectMention=/(?:tunisian|derja|dialect|اللهجة|لهجة|تونسي|تونسية)/i.test(body);
 const negativeDialect=/(?:\b(?:not|isn't|isnt|incorrect|wrong|lacks?|missing|inappropriate|unnatural|poor|bad|formal|fails?|failed)\b.{0,90}\b(?:tunisian|derja|dialect|arabic|لهجة|اللهجة|تونسي|تونسية|عربي|العربية)\b|\b(?:tunisian|derja|dialect|arabic|لهجة|اللهجة|تونسي|تونسية|عربي|العربية)\b.{0,90}\b(?:not|isn't|isnt|incorrect|wrong|lacks?|missing|inappropriate|unnatural|poor|bad|formal|fails?|failed)\b)/i.test(body);
 const otherIssue=/(?:missing|omit|incomplete|format|tone|requirement|requested item|arithmetic|calculation|math|incorrect fact|wrong fact|factually wrong|wrong answer|incorrect answer|false information|inaccurate|factual error|wrong calculation|ناقص|مفقود|خطأ|غير صحيح)/i.test(body);
 const explicitlyRequestedDialect=/(?:tunisian|derja|dialect|اللهجة التونسية|لهجة تونسية|بالتونسي|بالدارجة|تونسي|تونسية)/i.test(String(task||""));
 return dialectMention&&negativeDialect&&!otherIssue&&!explicitlyRequestedDialect;
}
export function isFalseDialectPositiveRejection(verdict,task,answer){
 const value=String(verdict||"").trim();
 if(!/^(?:REJECTED|مرفوض)[:：]/i.test(value))return false;
 const body=value.replace(/^(?:REJECTED|مرفوض)[:：]\s*/i,"");
 const requested=/(?:tunisian|derja|dialect|اللهجة التونسية|لهجة تونسية|بالتونسي|بالدارجة|تونسي|تونسية)/i.test(String(task||""));
 if(!requested)return false;
 const otherIssue=/(?:missing|omit|incomplete|requested item|arithmetic|calculation|math|incorrect fact|wrong fact|factually wrong|wrong answer|incorrect answer|false information|inaccurate|factual error|wrong calculation|ناقص|مفقود|خطأ|غير صحيح)/i.test(body);
 if(otherIssue)return false;
 const acceptedPhrases=["نفسّر الحساب هكّا","نفسر الحساب هكا","نحسبوها هكّا","نحسبوها هكا"];
 const answerText=String(answer||"");
 const phraseEvidence=acceptedPhrases.some(phrase=>answerText.includes(phrase)&&body.includes(phrase));
 const labelsNaturalTunisianPhrase=/(?:formal|modern standard|pan-arabic|unnatural|numbered list|numbering|list are formal)/i.test(body);
 return phraseEvidence&&labelsNaturalTunisianPhrase;
}
export function isArithmeticOnlyRejection(s){
 const verdict=String(s||"").trim();
 if(!/^(?:REJECTED|مرفوض)[:：]/i.test(verdict))return false;
 const body=verdict.replace(/^(?:REJECTED|مرفوض)[:：]\s*/i,"");
 const arithmetic=/(arithmetic|calculation|math|multiplication|equation|الحساب|حسابية|العملية الحسابية|النتيجة الحسابية)/i.test(body);
 const qualityIssue=body.split(/[.!?؟\n]+/).some((sentence)=>
  /(?:\b(?:not|isn't|isnt|incorrect|wrong|fails?|failed|lacks?|missing|omits?|doesn't|does not|cannot|can't|inappropriate|unnatural|poor|bad)\b.{0,70}\b(?:dialect|tunisian|derja|language|tone|format|requirement|requested item)\b|\b(?:dialect|tunisian|derja|language|tone|format|requirement|requested item)\b.{0,70}\b(?:not|isn't|isnt|incorrect|wrong|fails?|failed|lacks?|missing|omits?|doesn't|does not|cannot|can't|inappropriate|unnatural|poor|bad)\b)/i.test(sentence)
 ) || /(?:missing|omit|incomplete|not in two sentences|ناقص|مفقود|جملتين)/i.test(body);
 return arithmetic&&!qualityIssue;
}
export function getCorruptionReason(s){
 if(!s||s.trim().length<3)return "empty_or_too_short";
 const normalized=s.toLowerCase().replace(/[\u200B-\u200D\uFEFF]/g,"").trim();
 if(/(?:user task:|role instruction:|strict output rules:|context from earlier stages:|success criteria:)/i.test(normalized))return "instruction_echo";
 if(/(?:^|\n)\s*(?:أنا\s+دور\s+(?:المخطط|المتخصص|المراجع|المنسق)|(?:planner|specialist|reviewer|coordinator)\s*[:：])/i.test(normalized))return "role_label_leak";
 const lines=normalized.split("\n").map(line=>line.replace(/^[-*•\d.)\s]+/,"").replace(/[.!؟?،,:;]+$/,"").trim()).filter(line=>line.length>12);
 const counts=new Map();
 for(const line of lines)counts.set(line,(counts.get(line)||0)+1);
 const repeated=[...counts.values()].reduce((sum,n)=>sum+Math.max(0,n-1),0);
 if(lines.length>=3&&repeated/lines.length>=0.6)return "repeated_content";
  // Character diversity is language-dependent: long Arabic, Chinese, and other
  // natural-language answers can have a low unique-character ratio without repetition.
  // Detect repeated lines above; do not classify output by raw character diversity.
 return null;
}
export function looksCorrupt(s){return getCorruptionReason(s)!==null;}
export function inspectResponseShape(result){
 const choice=Array.isArray(result?.choices)?result.choices[0]:undefined;
 const message=choice?.message;
 const delta=choice?.delta;
 const content=message&&Object.prototype.hasOwnProperty.call(message,"content")?message.content:delta?.content; const contentBlocks=Array.isArray(content)?content:[];
 return {
  choiceCount:Array.isArray(result?.choices)?result.choices.length:0,
  choiceKeys:choice&&typeof choice==="object"?Object.keys(choice).slice(0,12):[],
  finishReason:safeDiagnosticValue(choice?.finish_reason??choice?.finishReason,40),
  messageType:message===null?"null":Array.isArray(message)?"array":typeof message,
  messageKeys:message&&typeof message==="object"?Object.keys(message).slice(0,12):[],
  deltaKeys:delta&&typeof delta==="object"?Object.keys(delta).slice(0,12):[],
  contentType:content===null?"null":Array.isArray(content)?"array":typeof content,
  contentLength:typeof content==="string"?content.length:null,
  reasoningLength:typeof message?.reasoning==="string"?message.reasoning.length:typeof message?.reasoning_content==="string"?message.reasoning_content.length:null,
  contentBlockCount:contentBlocks.length,
  contentBlockTypes:contentBlocks.slice(0,8).map(block=>block&&typeof block==="object"?safeDiagnosticValue(block.type,30)||"object":typeof block)
 };
}
export function buildAgentRunOptions(messages,temperature=0.2,maxTokens=MAX_OUTPUT_TOKENS){
 return {
  messages,
  max_completion_tokens:maxTokens,
  temperature,
  top_p:0.85,
  chat_template_kwargs:{enable_thinking:false}
 };
}
export function getAgentOutputTokenLimit(attempt,previousValidation){
 return attempt>0&&previousValidation?.reason==="truncated_output"?RETRY_OUTPUT_TOKENS:MAX_OUTPUT_TOKENS;
}
export function validateAgentOutput(result,minChars=12){
 const extracted=extractText(result);
 const text=cleanText(result);
 const corruption=getCorruptionReason(text);
 const responseShape=inspectResponseShape(result);
 const reason=responseShape.finishReason==="length"?"truncated_output":!text.trim()?"empty_output":text.length<minChars?"below_minimum_length":corruption;
 const responseType=result===null?"null":Array.isArray(result)?"array":typeof result;
 const responseKeys=result&&typeof result==="object"&&!Array.isArray(result)?Object.keys(result).slice(0,12):[];
 return {valid:!reason,reason:reason||"valid",extractedLength:extracted.length,cleanedLength:text.length,responseType,responseKeys,...responseShape};
}
export function getRequestedLanguage(taskPrompt){
 const prompt=String(taskPrompt||"").toLowerCase();
 // A bilingual product/interface requirement is not an instruction to write
 // the workflow's final explanation in only one of those languages.
 const bilingualInterface=prompt.includes("بالعربية والفرنسية")||
  prompt.includes("بالفرنسية والعربية");
 if(bilingualInterface)return null;
 if(/\b(?:en français|en langue française|réponds? en français|rédige(?:r)?[^.\n]{0,50}en français|écris?[^.\n]{0,50}en français|en francais)\b/u.test(prompt))return "French";
 if(/\b(?:in english|write in english|answer in english|respond in english)\b/i.test(prompt))return "English";
 if(/(?:أجب\s+(?:لي\s+)?(?:فقط\s+)?بالعربية|اكتب\s+(?:الإجابة|الجواب|الرد|النص)?\s*(?:فقط\s+)?بالعربية|رد\s+بالعربية|جاوب\s+بالعربية|باللغة العربية فقط)/u.test(prompt))return "Arabic";
 return null;
}
export function getLanguageFailure(answer,taskPrompt=""){
 const requested=getRequestedLanguage(taskPrompt);
 if(!requested)return null;
 const text=String(answer||"");
 const arabic=(text.match(/[\u0600-\u06FF]/g)||[]).length;
 const latin=(text.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g)||[]).length;
 if((requested==="French"||requested==="English")&&arabic>=8&&arabic>latin*0.15){
  return {requested,message:"The answer must be written in "+requested+", but it contains substantial Arabic-script text. Rewrite the complete answer in "+requested+" only."};
 }
 if(requested==="Arabic"&&latin>=12&&latin>arabic*0.15){
  return {requested,message:"The answer must be written in Arabic, but it contains substantial Latin-script text. Rewrite the complete answer in Arabic."};
 }
 return null;
}

export function isOpenAIManagerEnabled(env){
 return env?.OPENAI_MANAGER_ENABLED==="true";
}
export function extractOpenAIResponseText(payload){
 if(typeof payload?.output_text==="string"&&payload.output_text.trim())return payload.output_text.trim();
 const parts=[];
 for(const item of Array.isArray(payload?.output)?payload.output:[]){
  for(const block of Array.isArray(item?.content)?item.content:[]){
   if((block?.type==="output_text"||block?.type==="text")&&typeof block.text==="string"&&block.text.trim())parts.push(block.text.trim());
  }
 }
 return parts.join("\n").trim();
}
export async function runOpenAIManager(prompt,env,fetchImpl=fetch){
 if(!isOpenAIManagerEnabled(env))return null;
 if(typeof env.OPENAI_API_KEY!=="string"||!env.OPENAI_API_KEY.trim())throw new Error("openai_manager_key_missing");
 if(typeof env.OPENAI_MANAGER_MODEL!=="string"||!env.OPENAI_MANAGER_MODEL.trim())throw new Error("openai_manager_model_missing");
 let response;
 try{
  response=await fetchImpl("https://api.openai.com/v1/responses",{
   method:"POST",
   headers:{"Authorization":"Bearer "+env.OPENAI_API_KEY,"Content-Type":"application/json"},
   body:JSON.stringify({
    model:env.OPENAI_MANAGER_MODEL,
    instructions:"You are the lead manager of Orbit Forge. Analyze the user's request and return a concise, actionable plan in at most three bullet points. Do not execute code or claim that work has been completed.",
    input:String(prompt||""),
    max_output_tokens:512,
    store:false
   }),
   signal:AbortSignal.timeout(15000)
  });
 }catch{
  throw new Error("openai_manager_request_failed");
 }
 if(!response.ok)throw new Error("openai_manager_http_"+response.status);
 const payload=await response.json().catch(()=>null);
 const text=extractOpenAIResponseText(payload);
 if(!text)throw new Error("openai_manager_empty_response");
 return text.slice(0,5000);
}

export class UsageCounter extends DurableObject {
 constructor(ctx,env){super(ctx,env);}
 async fetch(request){
  let body;try{body=await request.json();}catch{return new Response(JSON.stringify({error:"invalid_request"}),{status:400});}
  const {operation,day,userId,token,globalLimit=20,userLimit=10}=body||{};
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day||"")||typeof userId!=="string"||!userId||userId.length>128)return new Response(JSON.stringify({error:"invalid_request"}),{status:400});
  const globalKey="global:"+day,userKey="user:"+day+":"+userId;
  try{
   const result=await this.ctx.storage.transaction(async tx=>{
    if(operation==="reserve"){
     const globalUsed=parseUsageCounter(await tx.get(globalKey));
     const userUsed=parseUsageCounter(await tx.get(userKey));
     if(globalUsed===null||userUsed===null)throw new Error("counter_corrupt");
     if(globalUsed>=globalLimit)return {allowed:false,used:userUsed,projectUsed:globalUsed,limitType:"project"};
     if(userUsed>=userLimit)return {allowed:false,used:userUsed,projectUsed:globalUsed,limitType:"user"};
     const reservation=crypto.randomUUID();
     await tx.put(globalKey,globalUsed+1);
     await tx.put(userKey,userUsed+1);
     await tx.put("reservation:"+reservation,{globalKey,userKey});
     return {allowed:true,used:userUsed+1,projectUsed:globalUsed+1,token:reservation};
    }
    if(operation==="commit"||operation==="release"){
     if(typeof token!=="string")throw new Error("invalid_token");
     const reservation=await tx.get("reservation:"+token);
     if(!reservation)return {ok:true,alreadyFinalized:true};
     if(operation==="release"){
      const g=parseUsageCounter(await tx.get(reservation.globalKey));
      const u=parseUsageCounter(await tx.get(reservation.userKey));
      if(g===null||u===null)throw new Error("counter_corrupt");
      await tx.put(reservation.globalKey,Math.max(0,g-1));
      await tx.put(reservation.userKey,Math.max(0,u-1));
     }
     await tx.delete("reservation:"+token);
     return {ok:true};
    }
    throw new Error("invalid_operation");
   });
   return new Response(JSON.stringify(result),{status:200,headers:{"Content-Type":"application/json"}});
  }catch(error){
   return new Response(JSON.stringify({error:"counter_unavailable"}),{status:503,headers:{"Content-Type":"application/json"}});
  }
 }
}
export default{async fetch(request,env,ctx){
 const url=new URL(request.url),origin=request.headers.get("Origin")||"";
 if(request.method==="OPTIONS"){if(!isAllowedOrigin(origin))return new Response(null,{status:403});return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS, GET","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Max-Age":"86400","Vary":"Origin"}});}
 if(origin&&!isAllowedOrigin(origin))return json({error:"Origin not allowed"},403,origin);
 if(request.method==="GET"&&url.pathname==="/health")return json({status:"ready",engine:isOpenAIManagerEnabled(env)?"OpenAI Responses API + Cloudflare Workers AI":"Cloudflare Workers AI",model:MODEL,openAIManagerEnabled:isOpenAIManagerEnabled(env),openAIManagerConfigured:Boolean(env.OPENAI_API_KEY&&env.OPENAI_MANAGER_MODEL),openAIManagerModel:env.OPENAI_MANAGER_MODEL||null,agents:AGENT_DIRECTORY.map(agent=>agent.id),dailyTaskLimit:DAILY_TASK_LIMIT,dailyUserTaskLimit:DAILY_USER_TASK_LIMIT,defaultOutputTokensPerAgent:MAX_OUTPUT_TOKENS,maxOutputTokensPerAgent:RETRY_OUTPUT_TOKENS,paidProvidersEnabled:isOpenAIManagerEnabled(env)},200,origin);
 if(request.method==="GET"){const discovery=getDiscoveryPayload(url.pathname);if(discovery)return json(discovery,200,origin);}
 if((url.pathname!=="/run"&&url.pathname!=="/repair")||request.method!=="POST")return json({error:"Not found",availableEndpoints:["/","/health","/agents","/capabilities","/manifest","/openapi.json","/run","/repair"]},404,origin);
 const authorization=request.headers.get("Authorization")||"";
 if(!authorization.startsWith("Bearer "))return json({error:"A signed-in Supabase session is required."},401,origin);
 const authResponse=await fetch(env.SUPABASE_URL+"/auth/v1/user",{headers:{"apikey":env.SUPABASE_ANON_KEY,"Authorization":authorization}});
 if(!authResponse.ok)return json({error:"Session expired or invalid. Sign in again."},401,origin);
 const user=await authResponse.json();if(!user?.id)return json({error:"Unable to verify account."},401,origin);
 if(url.pathname==="/repair"){
  if(!env.GITHUB_REPAIR_TOKEN)return json({error:"github_repair_not_configured",message:"إصلاح الكود الآلي مازال يستنّى رمز GitHub آمن على الخادم."},503,origin);
  const repairLength=Number(request.headers.get("Content-Length")||"0");
  if(Number.isFinite(repairLength)&&repairLength>12000)return json({error:"Request body is too large."},413,origin);
  let repairBody;try{repairBody=await request.json();}catch{return json({error:"Invalid JSON body."},400,origin);}
  const repairPrompt=typeof repairBody?.prompt==="string"?repairBody.prompt.trim():"";
  if(!repairPrompt||repairPrompt.length>MAX_PROMPT_CHARS)return json({error:"Task must contain 1 to "+MAX_PROMPT_CHARS+" characters."},400,origin);
  if(!ctx?.exports?.UsageCounter)return json({error:"Usage protection is not configured."},503,origin);
  const repairDay=new Date().toISOString().slice(0,10);
  let repairReservation;
  try{
   const counterId=ctx.exports.UsageCounter.idFromName("orbit-forge-daily-limits");
   const counter=ctx.exports.UsageCounter.get(counterId);
   const reserved=await counter.fetch("https://usage-counter/reserve",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({operation:"reserve",day:repairDay,userId:user.id,globalLimit:DAILY_TASK_LIMIT,userLimit:DAILY_USER_TASK_LIMIT})});
   const reservation=await reserved.json();
   if(!reserved.ok||typeof reservation?.allowed!=="boolean")return json({error:"Usage protection is temporarily unavailable."},503,origin);
   if(!reservation.allowed)return json({error:"The daily task limit has been reached.",limitType:reservation.limitType},429,origin);
   repairReservation=reservation.token;
  }catch{return json({error:"Usage protection is temporarily unavailable."},503,origin);}
  const finalizeRepairReservation=async(operation)=>{
   if(!repairReservation)return;
   try{
    const counterId=ctx.exports.UsageCounter.idFromName("orbit-forge-daily-limits");
    await ctx.exports.UsageCounter.get(counterId).fetch("https://usage-counter/"+operation,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({operation,day:repairDay,userId:user.id,token:repairReservation})});
   }catch{}
  };
  try{
   const repairResult=await runRepositoryRepair(repairPrompt,env);
   await finalizeRepairReservation("commit");
   return json(repairResult,200,origin);
  }catch(error){
   await finalizeRepairReservation("release");
   const message=String(error?.message||"repair_failed").slice(0,180);
   const status=message==="github_repair_not_configured"?503:message.startsWith("github_http_")?502:422;
   console.error("Guarded repository repair failed",{userId:user.id,error:message});
   return json({success:false,error:message,message:"لم يتم تغيير الفرع الرئيسي أو الإنتاج. راجع سبب فشل الإصلاح."},status,origin);
  }
 }
 const contentLength=Number(request.headers.get("Content-Length")||"0");
 if(Number.isFinite(contentLength)&&contentLength>12000)return json({error:"Request body is too large."},413,origin);
 let body;try{body=await request.json();}catch{return json({error:"Invalid JSON body."},400,origin);}
 const prompt=typeof body?.prompt==="string"?body.prompt.trim():"";
 if(!prompt||prompt.length>MAX_PROMPT_CHARS)return json({error:"Task must contain 1 to "+MAX_PROMPT_CHARS+" characters."},400,origin);
 const day=new Date().toISOString().slice(0,10);
 if(!ctx?.exports?.UsageCounter)return json({error:"Usage protection is not configured. Please try again later."},503,origin);
 let reservation;
 let reservedUsage=0;
 let reservedProjectUsage=0;
 try{
  const counterId=ctx.exports.UsageCounter.idFromName("orbit-forge-daily-limits");
  const counter=ctx.exports.UsageCounter.get(counterId);
  const counterResponse=await counter.fetch("https://usage-counter/reserve",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({operation:"reserve",day,userId:user.id,globalLimit:DAILY_TASK_LIMIT,userLimit:DAILY_USER_TASK_LIMIT})});
  const counterResult=await counterResponse.json();
  if(!counterResponse.ok||!counterResult||typeof counterResult.allowed!=="boolean")return json({error:"Usage protection is temporarily unavailable. Please try again later."},503,origin);
  if(!counterResult.allowed){const projectLimit=counterResult.limitType==="project";return json({error:projectLimit?"The project daily limit has been reached. It resets at 00:00 UTC.":"Your account daily limit has been reached. It resets at 00:00 UTC.",limitType:counterResult.limitType,dailyLimit:projectLimit?DAILY_TASK_LIMIT:DAILY_USER_TASK_LIMIT,used:projectLimit?counterResult.projectUsed:counterResult.used},429,origin);}
  reservation=counterResult.token;
  reservedUsage=counterResult.used;
  reservedProjectUsage=counterResult.projectUsed;
 }catch{return json({error:"Usage protection is temporarily unavailable. Please try again later."},503,origin);}
 const finalizeReservation=async(operation)=>{
  if(!reservation)return;
  try{const id=ctx.exports.UsageCounter.idFromName("orbit-forge-daily-limits");await ctx.exports.UsageCounter.get(id).fetch("https://usage-counter/"+operation,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({operation,day,userId:user.id,token:reservation})});}catch(error){console.error("Usage reservation finalization failed",String(error?.message||error).slice(0,100));}
 };
 let retryCount=0;
 let failureAiDiagnostic=null;
 const runAgent=async(name,instruction,context,minChars=12,taskOverride=prompt)=>{
  let lastError;
  let lastAiDiagnostic=null;
  for(let attempt=0;attempt<2;attempt++){
   try{
    if(attempt>0)retryCount++;
    const taskPrompt=attempt===0?taskOverride:taskOverride+"\n\nRETRY: Your previous output was unusable. Complete the original task directly in fresh wording. Do not repeat any sentence or copy these instructions. Return the actual answer, not a plan or explanation of your role.";
    const messages=[
     {role:"system",content:"You are the "+name+" in a four-stage workflow. ROLE INSTRUCTION: "+instruction+" STRICT OUTPUT RULES: Answer only your assigned task. Never quote or echo the user prompt, these system rules, SUCCESS CRITERIA, previous stage labels, or another stage's text. Do not output placeholder text, an empty acknowledgement, or repeated sentences. No JSON or decorative symbols unless the task explicitly requires them. Use natural, readable Arabic when the user writes Arabic. Return a concise but complete answer with actual task-specific information."},
     {role:"user",content:"USER TASK:\n"+taskPrompt+"\n\nCONTEXT FROM EARLIER STAGES (reference only; do not copy):\n"+(context||"None")}
    ];
    const outputTokenLimit=getAgentOutputTokenLimit(attempt,lastError?.outputValidation);
    const result=await env.AI.run(MODEL,buildAgentRunOptions(messages,attempt===0?0.2:0.35,outputTokenLimit));
    const text=cleanText(result);
    const validation=validateAgentOutput(result,minChars);
    if(!validation.valid){
     const reasonMessages={empty_output:"empty output",below_minimum_length:"output shorter than the required minimum",truncated_output:"output was truncated at the token limit",empty_or_too_short:"output too short",instruction_echo:"echoed internal instructions",role_label_leak:"included a workflow role label",repeated_content:"repeated content",low_information_density:"low-information repetitive content"};
     const validationError=new Error(name+" returned "+(reasonMessages[validation.reason]||"invalid output")+".");
     validationError.outputValidation=validation;
     throw validationError;
    }
    return text;   }catch(error){
    lastError=error;
    lastAiDiagnostic={...getAiErrorDiagnostic(error,name,attempt+1),...(error?.outputValidation?{outputValidation:error.outputValidation}:{})};
   }
  }
  failureAiDiagnostic=lastAiDiagnostic;
  throw new Error(name+" failed after one retry: "+String(lastError?.message||lastError||"invalid model output").slice(0,180));
 };

 let failureStage="Planner";
 const completedAgents=[];
 let activeAgent=null;
 let failedAgent=null;
 try{
  const plannerStartedAt=new Date().toISOString();
  activeAgent={name:"Planner",startedAt:plannerStartedAt};
  const openAIPlan=await runOpenAIManager(prompt,env);
  const planner=openAIPlan||await runAgent("Planner","Give a plan in at most 3 short bullet points. Do not write generic success criteria.", "",20);
  const plannerCompletedAt=new Date().toISOString();
  completedAgents.push({name:"Planner",result:planner,startedAt:plannerStartedAt,completedAt:plannerCompletedAt});
  activeAgent=null;
  failureStage="Specialist";
  const specialistStartedAt=new Date().toISOString();
  activeAgent={name:"Specialist",startedAt:specialistStartedAt};
  let specialist=await runAgent("Specialist",SPECIALIST_INSTRUCTION,planner,3);
  let reviewer=""; let reviewerStartedAt=""; let reviewAccepted=false;
  for(let correctionAttempt=0;correctionAttempt<=2;correctionAttempt++){
   const arithmeticFailure=getArithmeticFailure(specialist,prompt);
   if(arithmeticFailure){
    if(correctionAttempt===2)throw new Error("Specialist could not correct arithmetic after two self-repair attempts: "+arithmeticFailure.message.slice(0,150));
    failureStage="Specialist";
    activeAgent={name:"Specialist",startedAt:new Date().toISOString(),result:specialist};
    specialist=await runAgent("Specialist",SPECIALIST_INSTRUCTION,planner+"\\n\\nSELF-REPAIR: The Worker detected this exact arithmetic error: "+arithmeticFailure.message+". Recalculate independently, correct every affected number, and return the complete answer.",3,prompt+"\\n\\nCorrection required: "+arithmeticFailure.message+". Recalculate and correct the answer before responding.");
    continue;
   }
   const sentenceFailure=getSentenceCountFailure(specialist,prompt);
   if(sentenceFailure){
    if(correctionAttempt===2)throw new Error("Specialist could not satisfy the requested sentence count after two self-repair attempts: "+sentenceFailure.message);
    failureStage="Specialist";
    activeAgent={name:"Specialist",startedAt:new Date().toISOString(),result:specialist};
    specialist=await runAgent("Specialist",SPECIALIST_INSTRUCTION,planner+"\n\nSELF-REPAIR: "+sentenceFailure.message+" Rewrite the complete answer in exactly "+sentenceFailure.required+" sentences.",3,prompt+"\n\nFORMAT CORRECTION REQUIRED: Your complete answer must contain exactly "+sentenceFailure.required+" sentences. Your previous answer contained "+sentenceFailure.actual+". Return the complete answer in exactly "+sentenceFailure.required+" sentences, with no extra introductory or closing sentence.");
    continue;
   }
   const languageFailure=getLanguageFailure(specialist,prompt);
   if(languageFailure){
    if(correctionAttempt===2)throw new Error("Specialist could not satisfy the requested language after two self-repair attempts: "+languageFailure.message);
    failureStage="Specialist";
    activeAgent={name:"Specialist",startedAt:new Date().toISOString(),result:specialist};
    specialist=await runAgent("Specialist",SPECIALIST_INSTRUCTION,planner+"\\n\\nLANGUAGE SELF-REPAIR: "+languageFailure.message,3,prompt+"\\n\\nLANGUAGE CORRECTION REQUIRED: "+languageFailure.message+" The requested language has priority over the language used in earlier-stage context. Return only the complete answer in the requested language.");
    continue;
   }
   failureStage="Reviewer";
   reviewerStartedAt=new Date().toISOString();
   activeAgent={name:"Reviewer",startedAt:reviewerStartedAt};
   const reviewerTask=maskSentenceCountRequirementForReviewer(maskArithmeticForReviewer(prompt,prompt));
   const reviewerAnswer=maskArithmeticClaimsForReviewer(maskArithmeticForReviewer(specialist,prompt,true));
   const reviewerInput=buildReviewerTask(reviewerTask,reviewerAnswer);
   reviewer=await runAgent("Reviewer",REVIEWER_INSTRUCTION,"",2,reviewerInput);
   if((isArithmeticOnlyRejection(reviewer)&&!getArithmeticFailure(specialist,prompt))||(isSentenceCountOnlyRejection(reviewer)&&!getSentenceCountFailure(specialist,prompt))||isUnrequestedDialectOnlyRejection(reviewer,prompt)||isFalseDialectPositiveRejection(reviewer,prompt,specialist)){
    reviewer="ACCEPTED";
    reviewAccepted=true;
    break;
   }
   if(isReviewApproved(reviewer)){reviewAccepted=true;break;}
   if(correctionAttempt===2)break;
   failureStage="Specialist";
   activeAgent={name:"Specialist",startedAt:new Date().toISOString(),result:specialist};
   specialist=await runAgent("Specialist",SPECIALIST_INSTRUCTION,planner+"\\n\\nSELF-REPAIR REQUIRED. Reviewer feedback: "+reviewer+". Correct the specific issue while preserving every correct part of the answer. Return the complete corrected answer.",3,prompt+"\\n\\nYour previous answer was rejected for this specific reason: "+reviewer+". Fix that issue and return the complete answer.");
  }
  if(!reviewAccepted){
   failedAgent={...(activeAgent||{name:"Reviewer",startedAt:reviewerStartedAt}),completedAt:new Date().toISOString(),result:reviewer};
   activeAgent=null;
   throw new Error("Reviewer rejected the Specialist answer after two self-repair attempts: "+String(reviewer).slice(0,150));
  }
  const specialistCompletedAt=new Date().toISOString();
  completedAgents.push({name:"Specialist",result:specialist,startedAt:specialistStartedAt,completedAt:specialistCompletedAt});
  completedAgents.push({name:"Reviewer",result:reviewer,startedAt:reviewerStartedAt,completedAt:new Date().toISOString()});
  activeAgent=null;
  failureStage="Coordinator";
  const coordinatorStartedAt=new Date().toISOString();
  activeAgent={name:"Coordinator",startedAt:coordinatorStartedAt};
  let final=await runAgent("Coordinator","Produce the complete final answer for the user, once only. Use the Specialist answer and apply only necessary Reviewer corrections. Do not include stage names, plans, criteria, or repeated content.", "Original user task:\n"+prompt+"\n\nSpecialist answer:\n"+specialist+"\nReviewer verdict:\n"+reviewer,3);
  activeAgent.result=final;
  const coordinatorLanguageFailure=getLanguageFailure(final,prompt);
  if(coordinatorLanguageFailure){
   const reason="Final answer failed requested-language verification. "+coordinatorLanguageFailure.message;
   failedAgent={...activeAgent,completedAt:new Date().toISOString(),result:reason};
   activeAgent=null;
   throw new Error("Coordinator final answer rejected: "+reason.slice(0,180));
  }
  const coordinatorArithmeticFailure=getArithmeticFailure(final,prompt);
  if(coordinatorArithmeticFailure){
   const reason="REJECTED: Final answer failed arithmetic verification. "+coordinatorArithmeticFailure.message;
   failedAgent={...activeAgent,completedAt:new Date().toISOString(),result:reason};
   activeAgent=null;
   throw new Error("Coordinator final answer rejected: "+reason.slice(0,180));
  }
  const coordinatorSentenceFailure=getSentenceCountFailure(final,prompt);
  if(coordinatorSentenceFailure){
   retryCount++;
   const required=coordinatorSentenceFailure.required;
   const correctedFinal=await runAgent("Coordinator","Rewrite the complete final answer in exactly "+required+" sentences. Preserve all correct facts and calculations. Return only the final answer.", "Original user task:\\n"+prompt+"\\n\\nPrevious final answer:\\n"+final+"\\n\\nRequired correction: "+coordinatorSentenceFailure.message,3,prompt+"\\n\\nFORMAT CORRECTION: Return the complete final answer in exactly "+required+" sentences. No extra introduction or closing sentence.");
   const correctedArithmeticFailure=getArithmeticFailure(correctedFinal,prompt);
   if(correctedArithmeticFailure)throw new Error("Coordinator sentence-count repair introduced an arithmetic error: "+correctedArithmeticFailure.message);
   const remainingSentenceFailure=getSentenceCountFailure(correctedFinal,prompt);
   if(remainingSentenceFailure)throw new Error("Coordinator could not satisfy the requested sentence count: "+remainingSentenceFailure.message);
   final=correctedFinal;
   activeAgent.result=final;
  }
  const coordinatorCompletedAt=new Date().toISOString();
  completedAgents.push({name:"Coordinator",result:final,startedAt:coordinatorStartedAt,completedAt:coordinatorCompletedAt});
  activeAgent=null;
  await finalizeReservation("commit");
  return json({success:true,engine:isOpenAIManagerEnabled(env)?"OpenAI Responses API + Cloudflare Workers AI":"Cloudflare Workers AI",model:MODEL,openAIManagerEnabled:isOpenAIManagerEnabled(env),openAIManagerModel:isOpenAIManagerEnabled(env)?env.OPENAI_MANAGER_MODEL:null,taskId:crypto.randomUUID(),agents:completedAgents,final,usage:{agentCalls:4,defaultOutputTokensPerAgent:MAX_OUTPUT_TOKENS,maxOutputTokensPerAgent:RETRY_OUTPUT_TOKENS,dailyTaskLimit:DAILY_USER_TASK_LIMIT,dailyTasksUsed:reservedUsage,dailyProjectTaskLimit:DAILY_TASK_LIMIT,dailyProjectTasksUsed:reservedProjectUsage,freeAllocationGuard:"No Gemini, Manus, or paid external provider calls.",retryAttempts:retryCount}},200,origin);
 }catch(error){await finalizeReservation("release");if(!failedAgent&&activeAgent)failedAgent={...activeAgent,completedAt:new Date().toISOString()};const incidentId=crypto.randomUUID();const failure=getWorkflowFailure(error,failureStage,failureAiDiagnostic);console.error("AI workflow failed",{incidentId,...failure});return json({success:false,error:"The AI task could not be completed.",incidentId,...failure,model:MODEL,agents:completedAgents,failedAgent,usage:{dailyTaskLimit:DAILY_USER_TASK_LIMIT,dailyProjectTaskLimit:DAILY_TASK_LIMIT,dailyTasksUsed:0,retryAttempts:retryCount}},502,origin);}
}};