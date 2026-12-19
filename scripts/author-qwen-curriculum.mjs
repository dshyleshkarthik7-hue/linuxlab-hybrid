#!/usr/bin/env node
import { readFile, mkdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { orchestrateDraft } from "./lib/ai-orchestrator.mjs";
const root=path.resolve(fileURLToPath(new URL("..",import.meta.url)));

const arg=(n,d)=>{const eq=process.argv.find(v=>v.startsWith(n+"=")),i=process.argv.indexOf(n),raw=eq?eq.slice(n.length+1):i>=0?process.argv[i+1]:undefined;if(raw===undefined)return d;const x=Number(raw);if(!Number.isSafeInteger(x)||x<0)throw new Error(n+" must be a non-negative integer");return x;};
const all=process.argv.includes("--all"),start=arg("--start",0),count=all?Infinity:Math.min(10,Math.max(1,arg("--count",5)));

const data=JSON.parse(await readFile(path.join(root,"learn/curriculum.json"),"utf8"));if(!Array.isArray(data.lessons)||data.lessons.length!==data.lessonCount)throw new Error("Curriculum count mismatch");
const pilotLabel=process.env.AI_DRAFT_LABEL||"";if(pilotLabel&&!/^[a-z0-9-]{1,48}$/.test(pilotLabel))throw new Error("AI_DRAFT_LABEL must be a lowercase slug (1-48 characters).");const out=pilotLabel?path.join(root,"artifacts/ai-pilot",pilotLabel,"curriculum"):path.join(root,"data/curriculum-research");await mkdir(out,{recursive:true});
const parse=s=>{s=String(s).trim();const a=s.indexOf("{"),b=s.lastIndexOf("}");if(a<0||b<=a)throw new Error("Invalid JSON from Qwen");return JSON.parse(s.slice(a,b+1));};
const required=["title","objective","prerequisites","explanation","workedExample","expectedResult","commonMistakes","exercise","challenge","reflection"];
const validate=d=>{
  for(const k of required)if(typeof d[k]!=="string"||d[k].trim().length<25)throw new Error("Missing or shallow "+k);
  if(!Array.isArray(d.steps)||d.steps.length<3||d.steps.some(step=>typeof step!=="string"||step.trim().length<12))throw new Error("Need at least three substantive instructional steps");
  if(!Array.isArray(d.quiz)||d.quiz.length<5)throw new Error("Need at least five quiz questions");
  const questions=new Set();
  for(const [i,q] of d.quiz.entries()){
    if(!q||typeof q.question!=="string"||q.question.trim().length<12||!Array.isArray(q.options)||q.options.length<3||q.options.length>5||q.options.some(option=>typeof option!=="string"||option.trim().length<2)||!Number.isInteger(q.answerIndex)||q.answerIndex<0||q.answerIndex>=q.options.length||typeof q.explanation!=="string"||q.explanation.trim().length<12)throw new Error("Malformed quiz question at index "+i);
    const question=q.question.trim().replace(/\\s+/g," ").toLocaleLowerCase();
    if(questions.has(question))throw new Error("Duplicate quiz question at index "+i);
    questions.add(question);
    const options=q.options.map(option=>option.trim().replace(/\\s+/g," ").toLocaleLowerCase());
    if(new Set(options).size!==options.length)throw new Error("Duplicate quiz options at index "+i);
  }
  if(!Array.isArray(d.safetyNotes)||!d.safetyNotes.length||d.safetyNotes.some(note=>typeof note!=="string"||!note.trim()))throw new Error("Safety notes required");
  if(!Array.isArray(d.sources)||!d.sources.length)throw new Error("Candidate sources required");
  for(const [i,source] of d.sources.entries()){
    let url;try{url=new URL(source?.url);}catch{throw new Error("Invalid candidate source URL at index "+i);}
    if(typeof source?.title!=="string"||!source.title.trim()||url.protocol!=="https:"||!url.hostname.includes("."))throw new Error("Candidate source must have a title and HTTPS URL at index "+i);
  }
  return d;
};
const selected=data.lessons.slice(start,all?undefined:start+count);if(!selected.length)throw new Error("No lessons at offset "+start);let made=0,failed=0;
for(const lesson of selected){const id=String(lesson.id||"").replace(/[^A-Za-z0-9_.-]/g,"-");if(!id){failed++;continue;}const file=path.join(out,id+".json");try{await access(file);console.log("SKIP existing "+id);continue;}catch{}
const prompt="Write a detailed topic-specific Linux lesson. JSON keys: title, objective, prerequisites, explanation, steps, workedExample, expectedResult, commonMistakes, exercise, challenge, quiz, reflection, safetyNotes, sources. Preserve topic and level from this unverified context: "+JSON.stringify({id:lesson.id,track:lesson.track,topic:lesson.topic,title:lesson.title,level:lesson.level,objective:lesson.objective,explanation:lesson.explanation,workedExample:lesson.workedExample,expectedResult:lesson.expectedResult}).slice(0,4500)+"\nProvide at least 3 ordered steps; safe example and expected behavior without pretending to execute; distinct exercise and challenge with completion criteria, hints and solution outlines; at least 5 different multiple-choice questions with 3-5 options, zero-based answerIndex and explanation; common mistakes, limitations, safety notes, candidate source title/URL. No destructive commands, credentials, unsafe privilege escalation, or attack instructions. Avoid generic templates. Never claim review, source verification, or execution. Candidate sources are unverified.";
try{const result=await orchestrateDraft({systemPrompt:"Careful Linux educator. Return valid JSON, state uncertainty, never claim unperformed checks.",userPrompt:prompt,parse,validate,maxTokens:5000,timeoutMs:120000});const draft=result.draft;const record={schemaVersion:1,lessonId:lesson.id,track:lesson.track,topic:lesson.topic,level:lesson.level||"unspecified",status:"draft",model:{provider:result.stages.generator.provider,id:result.stages.generator.model,strategyVersion:result.strategyVersion,stages:result.stages,generatedAt:new Date().toISOString()},content:draft,sourceVerification:"unverified-candidates",executionVerification:"not-run",humanReview:"pending"};await writeFile(file,JSON.stringify(record,null,2)+"\n",{flag:"wx"});made++;console.log("DRAFT "+lesson.id+" [generator "+result.stages.generator.model+"; verifier "+result.stages.verifier.model+"; final "+result.stages.final.model+"]");}catch(e){failed++;console.error("ERROR "+lesson.id+": "+String(e.message||e));}await new Promise(resolve=>setTimeout(resolve,Math.max(1000,Number(process.env.AI_DELAY_MS||1800))));}
console.log("Curriculum drafts "+made+"; failures "+failed+"; considered "+selected.length+". Nothing published.");if(failed)process.exitCode=1;
