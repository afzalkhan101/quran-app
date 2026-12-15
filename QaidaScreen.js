import React, { useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import * as Speech from "expo-speech";
import { useAudioPlayer } from "expo-audio";
import { describeArabicSpelling, rankSpellingVoices } from "./arabicSpelling";
import { getPracticeVoices, pauseBetweenParts, speakPracticeText } from "./practiceSpeech";
import { qaidaLessons } from "./qaidaLessons";
import { qaidaLessonCopy } from "./qaidaTranslations";
import { localeFor, translator } from "./i18n";

const progressKey = "qg_qaida_completed";
const gold = "#e8ce96";
const recordingBase = "https://audio.qurancdn.com/";
const speeds = [0.6,0.75,0.9,1,1.15,1.25];
const normalSpeedIndex = speeds.indexOf(1);

export default function QaidaScreen({lessonIndex,palette,language,onLesson,onNext,onPauseRecitation}) {
 const lesson=qaidaLessons[lessonIndex];
 const singleLetterNames=lesson?.id==="letters";
 const locale=localeFor(language);
 const t=translator(language);
 const copy=lesson ? qaidaLessonCopy(locale,lessonIndex,lesson) : null;
 const [completed,setCompleted]=useState([]);
 const [ready,setReady]=useState(false);
 const [includeSpelling,setIncludeSpelling]=useState(true);
 const [speedIndex,setSpeedIndex]=useState(normalSpeedIndex);
 const speedSetting=useRef(normalSpeedIndex);
 const speedLabel=`${new Intl.NumberFormat(locale,{maximumFractionDigits:2}).format(speeds[speedIndex])}×`;
 const [selected,setSelected]=useState(null);
 const [playing,setPlaying]=useState(false);
 const [notices,setNotices]=useState([]);
 const [voiceOptions,setVoiceOptions]=useState(null);
 const [voicePreferences,setVoicePreferences]=useState({});
 const voiceKey=`qg_qaida_voice_${locale}`;
 const preferredVoice=voicePreferences[locale];
 const playback=useRef(null);
 const scroll=useRef(null);
 const clip=useAudioPlayer(null);

 useEffect(()=>{
  let active=true;
  AsyncStorage.getItem(voiceKey).then(voice=>{
   if(active && voice) setVoicePreferences(previous=>locale in previous ? previous : {...previous,[locale]:voice});
  }).catch(()=>{});
  return ()=>{active=false;};
 },[locale,voiceKey]);

 useEffect(()=>{
  let active=true;
  AsyncStorage.getItem(progressKey)
   .then(raw=>{
    if(!active || !raw) return;
    const saved=JSON.parse(raw);
    if(Array.isArray(saved)) setCompleted(saved.filter(id=>qaidaLessons.some(item=>item.id===id)));
   })
   .catch(()=>{})
   .finally(()=>{if(active) setReady(true);});
  return ()=>{active=false;};
 },[]);

 useEffect(()=>{
  if(ready) AsyncStorage.setItem(progressKey,JSON.stringify(completed)).catch(()=>{});
 },[ready,completed]);

 useEffect(()=>{
  clip.pause();
  setSelected(null);
  setPlaying(false);
  setNotices([]);
  setVoiceOptions(null);
  scroll.current?.scrollTo({y:0,animated:false});
  return ()=>{
   if(playback.current) {
    const request=playback.current;
    playback.current=null;
    request.cancelClip?.();
    Speech.stop().catch(()=>{});
   }
  };
 },[clip,lessonIndex,locale]);

 function stopPlayback() {
  if(!playback.current) return;
  const request=playback.current;
  playback.current=null;
  request.cancelClip?.();
  clip.pause();
  setPlaying(false);
  return Speech.stop().catch(()=>{});
 }
 function setRecordingSpeed(rate) {
  if(Platform.OS==="android") clip.setPlaybackRate(rate);
  else clip.setPlaybackRate(rate,"high");
 }
 async function openVoicePicker() {
  if(voiceOptions!==null) {
   setVoiceOptions(null);
   return;
  }
  setVoiceOptions(rankSpellingVoices(await getPracticeVoices(),locale,{preferFemale:true}));
 }
 async function chooseVoice(voice) {
  const identifier=voice?.identifier || "";
  setVoicePreferences(previous=>({...previous,[locale]:identifier}));
  AsyncStorage.setItem(voiceKey,identifier).catch(()=>{});
  const stopped=stopPlayback();
  if(!voice) return;
  const request={};
  playback.current=request;
  setPlaying(true);
  setNotices([]);
  try {
   onPauseRecitation();
   await stopped;
   const isCurrent=()=>playback.current===request;
   const sample=describeArabicSpelling(lesson.examples[0].text,locale);
   const spoken=await speakPracticeText(sample,[voice],{rate:0.94*speeds[speedSetting.current],isCurrent});
   if(isCurrent() && !spoken) setNotices(["audioRetry"]);
  } catch {
   if(playback.current===request) setNotices(["audioRetry"]);
  } finally {
   if(playback.current===request) {
    playback.current=null;
    setPlaying(false);
   }
  }
 }
 function adjustSpeed(step) {
  const next=Math.max(0,Math.min(speeds.length-1,speedSetting.current+step));
  speedSetting.current=next;
  setSpeedIndex(next);
  if(playback.current?.cancelClip) setRecordingSpeed(speeds[next]);
 }
 function playClip(path,request) {
  return new Promise(resolve=>{
   let listener;
   let timer;
   function finish(success) {
    listener?.remove();
    clearTimeout(timer);
    request.cancelClip=null;
    resolve(success);
   }
   request.cancelClip=()=>finish(false);
   try {
    clip.replace({uri:recordingBase+path});
    listener=clip.addListener("playbackStatusUpdate",status=>{
     if(status.didJustFinish) finish(true);
     else if(status.error) finish(false);
    });
    timer=setTimeout(()=>finish(false),30000);
    setRecordingSpeed(speeds[speedSetting.current]);
    clip.play();
   } catch {
    finish(false);
   }
  });
 }

 async function playExamples(examples) {
  const stopped=stopPlayback();
  const request={};
  playback.current=request;
  setPlaying(true);
  setNotices([]);
  setSelected(examples[0]);
  try {
   onPauseRecitation();
   await stopped;
   if(playback.current!==request) return;
   const voices=await getPracticeVoices();
   if(playback.current!==request) return;
   const isCurrent=()=>playback.current===request;
   const availableSpellingVoices=rankSpellingVoices(voices,locale,{preferFemale:true,selectedVoice:preferredVoice});
   const chosenVoice=availableSpellingVoices.find(voice=>voice.identifier===preferredVoice);
   const spellingVoices=chosenVoice ? [chosenVoice] : availableSpellingVoices;
   const arabicVoices=locale==="ar" ? spellingVoices : rankSpellingVoices(voices,"ar",{preferFemale:true});
   const spellingIsEnough=singleLetterNames && includeSpelling && spellingVoices.length>0;
   const needsArabicVoice=!spellingIsEnough && !arabicVoices.length && examples.some(example=>!example.audio);
   const unavailable=[];
   if(needsArabicVoice) unavailable.push("needArabic");
   if(includeSpelling && !spellingVoices.length) unavailable.push("noVoice");
   setNotices(unavailable);
   if(!arabicVoices.length && (!includeSpelling || !spellingVoices.length) && examples.every(example=>!example.audio)) return;
   for(const example of examples) {
    if(!isCurrent()) return;
    setSelected(example);
    const spelling=describeArabicSpelling(example.text,locale);
    if(includeSpelling && spellingVoices.length && spelling) {
     const spoken=await speakPracticeText(spelling,spellingVoices,{rate:0.94*speeds[speedSetting.current],isCurrent});
     if(!isCurrent()) return;
     if(spoken && singleLetterNames) continue;
     if(spoken && (example.audio || arabicVoices.length)) await pauseBetweenParts();
     if(!isCurrent()) return;
     if(!spoken) setNotices([...unavailable,"audioRetry"]);
    }
    if(example.audio) {
     const played=await playClip(example.audio,request);
     if(playback.current!==request) return;
     if(!played) {
      clip.pause();
      setNotices(["audioRetry"]);
     }
    } else if(arabicVoices.length) {
     const spoken=await speakPracticeText(example.speech || example.text,arabicVoices,{rate:0.88*speeds[speedSetting.current],isCurrent});
     if(isCurrent() && !spoken) setNotices([...unavailable,"audioRetry"]);
    }
   }
  } catch {
   if(playback.current===request) setNotices(["audioRetry"]);
  } finally {
   if(playback.current===request) {
    playback.current=null;
    setPlaying(false);
   }
  }
 }

 const textStyle={color:palette.text};
 const cardStyle={backgroundColor:palette.card,borderColor:palette.border};

 if(!lesson) return <ScrollView contentContainerStyle={styles.content}>
  <View style={[styles.hero,{backgroundColor:palette.hero}]}>
   <Text accessibilityRole="header" style={styles.heroTitle}>{t("qaida")}</Text>
   <Text style={styles.heroText}>{t("qaidaIntro")}</Text>
   <Text style={styles.progress}>{t("qaidaProgress",{done:completed.length,total:qaidaLessons.length})}</Text>
  </View>
  {qaidaLessons.map((item,index)=>{
   const done=completed.includes(item.id);
   const lessonCopy=qaidaLessonCopy(locale,index,item);
   return <Pressable key={item.id} accessibilityRole="button" onPress={()=>onLesson(index)}
    style={({pressed})=>[styles.lessonRow,cardStyle,pressed&&{backgroundColor:palette.soft}]}>
    <View style={[styles.lessonNumber,{backgroundColor:palette.soft}]}>
     {done ? <Ionicons name="checkmark" color={palette.accent} size={20}/>
      : <Text style={[styles.numberText,{color:palette.accent}]}>{index+1}</Text>}
    </View>
    <View style={styles.lessonDetails}>
     <Text style={[styles.lessonTitle,textStyle]}>{lessonCopy.title}</Text>
     <Text style={[styles.caption,{color:palette.muted}]}>{lessonCopy.summary}</Text>
    </View>
    <Ionicons name="chevron-forward" color={palette.accent} size={18}/>
   </Pressable>;
  })}
 </ScrollView>;

 const done=completed.includes(lesson.id);
 return <ScrollView ref={scroll} contentContainerStyle={styles.content}>
  <Text accessibilityRole="header" style={[styles.heading,textStyle]}>{copy.title}</Text>
  <Text style={[styles.caption,{color:palette.text}]}>{copy.instruction}</Text>
  <View style={styles.actions}>
   <Pressable accessibilityRole="switch" accessibilityState={{checked:includeSpelling}} onPress={()=>{
    stopPlayback();
    setIncludeSpelling(value=>!value);
    setNotices([]);
   }} style={[styles.control,{backgroundColor:palette.soft}]}>
    <Ionicons name={includeSpelling ? "checkmark-circle" : "volume-medium"} color={palette.accent} size={19}/>
    <Text style={[styles.controlText,textStyle]}>{t(includeSpelling ? "qaidaSpell" : "qaidaPronounce")}</Text>
   </Pressable>
   <Pressable accessibilityRole="button" onPress={()=>playing ? stopPlayback() : playExamples(lesson.examples)}
    style={[styles.control,{backgroundColor:gold}]}>
    <Ionicons name={playing ? "stop" : "play"} color="#123f33" size={17}/>
    <Text style={styles.controlText}>{t(playing ? "stop" : "playLesson")}</Text>
   </Pressable>
  </View>
  {includeSpelling ? <Pressable accessibilityRole="button" accessibilityState={{expanded:voiceOptions!==null}}
   onPress={openVoicePicker} style={[styles.voiceToggle,{backgroundColor:palette.soft}]}>
   <Ionicons name="person-outline" color={palette.accent} size={18}/>
   <Text style={[styles.controlText,textStyle]}>{t("qaidaVoice")}</Text>
   <Ionicons name={voiceOptions===null ? "chevron-down" : "chevron-up"} color={palette.accent} size={16}/>
  </Pressable> : null}
  {includeSpelling && voiceOptions!==null ? <View style={styles.actions}>
   <Pressable accessibilityRole="button" accessibilityState={{selected:!preferredVoice}} onPress={()=>chooseVoice()}
    style={[styles.control,{backgroundColor:!preferredVoice ? gold : palette.soft}]}>
    <Text style={[styles.controlText,preferredVoice&&textStyle]}>{t("automaticVoice")}</Text>
   </Pressable>
   {voiceOptions.map((voice,index)=><Pressable key={voice.identifier} accessibilityRole="button"
    accessibilityState={{selected:preferredVoice===voice.identifier}} onPress={()=>chooseVoice(voice)}
    style={[styles.control,{backgroundColor:preferredVoice===voice.identifier ? gold : palette.soft}]}>
    <Text style={[styles.controlText,preferredVoice!==voice.identifier&&textStyle]}>{t("numberedVoice",{number:index+1})}</Text>
   </Pressable>)}
   {!voiceOptions.length ? <Text style={[styles.caption,textStyle]}>{t("noVoice")}</Text> : null}
  </View> : null}
  <View style={[styles.speedControl,cardStyle]}>
   <Text style={[styles.controlText,textStyle]}>{t("practiceSpeed")}</Text>
   <View style={styles.speedButtons}>
    <Pressable accessibilityRole="button" accessibilityLabel={t("slower")} disabled={speedIndex===0}
     onPress={()=>adjustSpeed(-1)} style={[styles.speedButton,{backgroundColor:palette.soft},speedIndex===0&&styles.disabled]}>
     <Ionicons name="remove" size={20} color={palette.accent}/>
    </Pressable>
    <Text accessibilityLiveRegion="polite" style={[styles.speedValue,textStyle]}>{speedLabel}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={t("faster")} disabled={speedIndex===speeds.length-1}
     onPress={()=>adjustSpeed(1)} style={[styles.speedButton,{backgroundColor:palette.soft},speedIndex===speeds.length-1&&styles.disabled]}>
     <Ionicons name="add" size={20} color={palette.accent}/>
    </Pressable>
   </View>
  </View>
  {notices.length>0 ? <Text accessibilityLiveRegion="polite" style={[styles.caption,textStyle]}>{notices.map(key=>t(key)).join(" ")}</Text> : null}
  {selected ? <View style={[styles.spelling,{backgroundColor:palette.soft}]}>
   <Text style={[styles.selectedWord,textStyle]}>{selected.text}</Text>
   {includeSpelling ? <Text accessibilityLiveRegion="polite" style={[styles.caption,textStyle]}>
    {describeArabicSpelling(selected.text,locale)}
   </Text> : null}
   {!singleLetterNames || !includeSpelling ? <Text style={[styles.audioSource,{color:palette.text}]}>
    {t(selected.audio ? "recorded" : "deviceArabic")}
   </Text> : null}
  </View> : null}
  <View style={styles.examples}>
   {lesson.examples.map(example=>{
    const active=selected===example;
    return <Pressable key={example.text} accessibilityRole="button" accessibilityState={{selected:active}}
     onPress={()=>playExamples([example])}
     style={({pressed})=>[styles.example,cardStyle,active&&{backgroundColor:gold,borderColor:gold},pressed&&{opacity:0.75}]}>
     <Text style={[styles.arabic,{color:active ? "#123f33" : palette.text}]}>{example.text}</Text>
    </Pressable>;
   })}
  </View>
  <View style={styles.actions}>
   <Pressable accessibilityRole="button" accessibilityState={{disabled:done || !ready}} disabled={done || !ready}
    onPress={()=>setCompleted(previous=>previous.includes(lesson.id) ? previous : [...previous,lesson.id])}
    style={[styles.control,{backgroundColor:palette.soft}]}>
    <Ionicons name={done ? "checkmark-circle" : "checkmark"} color={palette.accent} size={20}/>
    <Text style={[styles.controlText,textStyle]}>{t(done ? "lessonDone" : "finishLesson")}</Text>
   </Pressable>
   {lessonIndex+1<qaidaLessons.length ? <Pressable accessibilityRole="button" onPress={()=>onNext(lessonIndex+1)}
    style={[styles.control,{backgroundColor:gold}]}>
    <Text style={styles.controlText}>{t("nextLesson")}</Text>
    <Ionicons name="arrow-forward" color="#123f33" size={18}/>
   </Pressable> : null}
  </View>
 </ScrollView>;
}

const styles=StyleSheet.create({
 content:{padding:18,paddingBottom:32,gap:12},
 hero:{borderRadius:20,padding:20,gap:5},
 heroTitle:{color:"#fff",fontSize:25,fontWeight:"800"},
 heroText:{color:"#e2eee6",fontSize:15},
 progress:{color:gold,fontSize:13,fontWeight:"700",marginTop:8},
 lessonRow:{borderWidth:1,borderRadius:15,padding:12,flexDirection:"row",alignItems:"center",gap:10},
 lessonNumber:{width:38,height:38,borderRadius:12,alignItems:"center",justifyContent:"center"},
 numberText:{fontSize:15,fontWeight:"800"},
 lessonDetails:{flex:1},
 lessonTitle:{fontSize:16,fontWeight:"800"},
 caption:{fontSize:14,lineHeight:22},
 heading:{fontSize:24,fontWeight:"800"},
 actions:{flexDirection:"row",flexWrap:"wrap",gap:8},
 voiceToggle:{minHeight:44,alignSelf:"flex-start",flexDirection:"row",alignItems:"center",gap:8,borderRadius:12,paddingHorizontal:12},
 speedControl:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:8,
  borderWidth:1,borderRadius:14,paddingVertical:6,paddingHorizontal:12},
 speedButtons:{flexDirection:"row",alignItems:"center",gap:8},
 speedButton:{width:44,height:44,borderRadius:11,alignItems:"center",justifyContent:"center"},
 speedValue:{fontSize:16,fontWeight:"800",minWidth:52,textAlign:"center",fontVariant:["tabular-nums"]},
 disabled:{opacity:0.4},
 control:{minHeight:44,borderRadius:13,paddingVertical:9,paddingHorizontal:12,flexDirection:"row",gap:7,alignItems:"center"},
 controlText:{color:"#123f33",fontSize:14,fontWeight:"700"},
 spelling:{borderRadius:14,padding:12,gap:4},
 selectedWord:{fontSize:27,textAlign:"right",writingDirection:"rtl"},
 audioSource:{fontSize:12,lineHeight:18},
 examples:{direction:"ltr",flexDirection:"row-reverse",flexWrap:"wrap",gap:8},
 example:{minWidth:56,maxWidth:"100%",minHeight:58,paddingHorizontal:11,borderWidth:1,borderRadius:13,alignItems:"center",justifyContent:"center"},
 arabic:{fontSize:28,lineHeight:44,writingDirection:"rtl"},
});
