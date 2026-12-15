import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { checkReadingWords,checkSpokenSpelling } from "./readingMatch";

const recognizer=requireOptionalNativeModule("ExpoSpeechRecognition");
const idle={phase:"idle",key:null,feedback:null,message:"",marks:null,active:null,whole:false};

export function subscribeToRecitationLevel(listener) {
 return recognizer?.addListener("volumechange",listener);
}

function waitForForeground() {
 if(AppState.currentState==null || AppState.currentState==="active") return Promise.resolve(true);
 return new Promise(resolve=>{
  function finish(active) {
   clearTimeout(timer);
   subscription.remove();
   resolve(active);
  }
  const subscription=AppState.addEventListener("change",state=>{
   if(state==="active") finish(true);
  });
  const timer=setTimeout(()=>finish(false),5000);
 });
}

export function useRecitationCheck(enabled) {
 const [state,setState]=useState(idle);
 const session=useRef(null);

 function finish(message) {
  const request=session.current;
  if(!request) return;
  clearTimeout(request.timer);
  session.current=null;
  setState(previous=>({...previous,phase:"idle",message:message ?? previous.message}));
 }

 useEffect(()=>{
  if(!enabled || !recognizer) return;
  const subscriptions=[
   recognizer.addListener("start",()=>{
    const request=session.current;
    if(!request?.started || request.stopping) return;
    clearTimeout(request.timer);
    request.timer=setTimeout(()=>{
     if(session.current===request) endUtterance(request);
    },45000);
    setState(previous=>({...previous,phase:"listening"}));
   }),
   recognizer.addListener("result",event=>{
    const request=session.current;
    if(!request?.started || request.cancelled || request.final) return;
    const heard=event.results?.[0];
    const isFinal=event.isFinal;
    if(request.spelling && !isFinal) return;
    const feedback=request.spelling
     ? heard && checkSpokenSpelling(request.spelling,heard.transcript,heard.confidence,request.locale)
     : heard ? checkReadingWords(request.words,heard.transcript,isFinal ? heard.confidence : -1,{partial:!isFinal}) : null;
    request.final=isFinal;
    const matched=Boolean(feedback && feedback.matched.every(Boolean) && !feedback.extra);
    const message=!isFinal ? "" : !feedback ? "readCheckUnclear" : feedback.matched.every(Boolean)
     ? (feedback.extra ? "readCheckExtra" : "readCheckMatched") : "readCheckReview";
    if(request.ayahs) {
     const ayah=request.ayahs[request.index];
     if(isFinal) request.passed=matched;
     if(!feedback) {
      if(isFinal) setState(previous=>({...previous,marks:request.marks,message}));
      return;
     }
     const marks={...request.marks[ayah.key]};
     let position=1;
     for(const [index,match] of feedback.matched.entries()) {
      if(match || isFinal) marks[index+1]=match ? "match" : "review";
      if(match) position=index+1;
     }
     const firstReview=isFinal ? feedback.matched.indexOf(false) : -1;
     if(firstReview>=0) position=firstReview+1;
     const nextMarks={...request.marks,[ayah.key]:marks};
     if(isFinal) request.marks=nextMarks;
     const updateMessage=message==="readCheckReview" ? "repeatRecitationAyah" : message;
     setState(previous=>({...previous,marks:nextMarks,active:{key:ayah.key,position},message:updateMessage || previous.message}));
     return;
    }
    setState(previous=>{
     if(!isFinal && previous.feedback?.matched.join()===feedback?.matched.join()) return previous;
     return {...previous,feedback:feedback ? {...feedback,final:isFinal} : null,message};
    });
   }),
   recognizer.addListener("error",event=>{
    const request=session.current;
    if(!request?.started || request.cancelled) return;
    request.failure=event.error==="not-allowed" ? "readCheckPermission"
     : event.error==="network" || event.error==="network-timeout" ? "readCheckNetwork"
     : ["no-speech","no-match","speech-timeout"].includes(event.error) ? "readCheckUnclear" : "readCheckUnavailable";
   }),
   recognizer.addListener("end",()=>{
    const request=session.current;
    if(!request?.started) return;
    if(request.ayahs) {
     clearTimeout(request.timer);
     const complete=request.passed && request.index===request.ayahs.length-1;
     const recoverable=!request.failure || request.failure==="readCheckUnclear";
     setState(previous=>({...previous,marks:request.marks}));
     if(request.stopping || complete || !recoverable) {
      finish(!recoverable ? request.failure : complete ? "readCheckMatched" :
       request.final && !request.passed ? undefined : "surahReadingStopped");
      return;
     }
     request.started=false;
     if(request.passed) {
      request.index++;
      setState(previous=>({...previous,phase:"starting",message:"",
       active:{key:request.ayahs[request.index].key,position:1}}));
     } else {
      setState(previous=>({...previous,phase:"starting",message:request.final ? previous.message : "readCheckUnclear"}));
     }
     request.timer=setTimeout(()=>startNative(request),350);
     return;
    }
    if(!request.final) setState(previous=>({...previous,feedback:null}));
    finish(request.cancelled ? "" : request.final ? undefined : request.failure || "readCheckUnclear");
   }),
   AppState.addEventListener("change",next=>{
    if(next==="background" && session.current?.started) cancel();
   }),
  ];
  return ()=>{
   subscriptions.forEach(subscription=>subscription.remove());
   const request=session.current;
   session.current=null;
   clearTimeout(request?.timer);
   if(request?.started) {
    try { recognizer.abort(); } catch {}
   }
  };
 },[enabled]);

 function startNative(request) {
  if(session.current!==request) return;
  request.started=true;
  request.failure="";
  request.final=false;
  request.passed=false;
  if(request.ayahs) request.words=request.ayahs[request.index].words;
  request.timer=setTimeout(()=>{
   if(session.current!==request) return;
   request.cancelled=true;
   const failure=request.failure || "readCheckUnavailable";
   finish(failure);
   try { recognizer.abort(); } catch {}
  },8000);
  try {
   recognizer.start({lang:request.lang || "ar-SA",requiresOnDeviceRecognition:false,interimResults:!request.spelling,continuous:false,
    maxAlternatives:1,recordingOptions:{persist:false},volumeChangeEventOptions:{enabled:true,intervalMillis:120}});
  } catch {
   finish("readCheckUnavailable");
  }
 }

 async function begin(key,request,beforeListen) {
  if(!enabled || !recognizer || session.current) return;
  session.current=request;
  setState({...idle,phase:"starting",key,whole:Boolean(request.ayahs),active:request.active ?? null});
  try {
   if(!recognizer.isRecognitionAvailable()) {
    finish("readCheckUnavailable");
    return;
   }
   let permission=await recognizer.getPermissionsAsync();
   if(session.current!==request) return;
   if(!permission.granted && permission.canAskAgain!==false) permission=await recognizer.requestPermissionsAsync();
   if(session.current!==request) return;
   if(!permission.granted) {
    finish("readCheckPermission");
    return;
   }
   await beforeListen();
   if(session.current!==request) return;
   const foreground=await waitForForeground();
   if(session.current!==request) return;
   if(!foreground) {
    cancel();
    return;
   }
   startNative(request);
  } catch {
   if(session.current===request) finish("readCheckUnavailable");
  }
 }

 function start(key,words,beforeListen) {
  if(words.length) return begin(key,{words},beforeListen);
 }

 function startSpelling(key,spelling,locale,beforeListen) {
  const lang={bn:"bn-BD",en:"en-GB",ar:"ar-SA",ur:"ur-PK",hi:"hi-IN"}[locale];
  if(spelling && lang) return begin(key,{spelling,locale,lang},beforeListen);
 }

 function startSurah(ayahs,beforeListen) {
  if(!ayahs.length) return;
  return begin(ayahs[0].key,{ayahs,index:0,marks:{},active:{key:ayahs[0].key,position:1}},beforeListen);
 }

 function endUtterance(request) {
  clearTimeout(request.timer);
  setState(previous=>({...previous,phase:"processing"}));
  request.timer=setTimeout(()=>{
   if(session.current!==request) return;
   finish("surahReadingStopped");
   try { recognizer.abort(); } catch {}
  },8000);
  try { recognizer.stop(); } catch { cancel(); }
 }

 function stop() {
  const request=session.current;
  if(!request || request.stopping) return;
  if(!request.started) {
   if(request.ayahs) finish("surahReadingStopped");
   return;
  }
  request.stopping=true;
  endUtterance(request);
 }

 function cancel() {
  const request=session.current;
  session.current=null;
  clearTimeout(request?.timer);
  if(request?.started) {
   try { recognizer.abort(); } catch {}
  }
  setState(idle);
 }

 return {...state,available:Boolean(recognizer),start,startSpelling,startSurah,stop,cancel};
}
