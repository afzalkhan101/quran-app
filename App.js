import React, { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, Appearance, BackHandler, FlatList, Modal, NativeModules, Pressable, ScrollView, StatusBar,
  StyleSheet, Text, TextInput, TouchableOpacity, View, Switch, Platform
} from "react-native";
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isRunningInExpoGo } from "expo";
import { Ionicons } from "@expo/vector-icons";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import * as Speech from "expo-speech";
import { describeArabicSpelling, rankSpellingVoices } from "./arabicSpelling";
import { getPracticeVoices, pauseBetweenParts, speakPracticeText } from "./practiceSpeech";
import { useRecitationCheck } from "./useRecitationCheck";
import RecitationListening from "./RecitationListening";
import QaidaScreen from "./QaidaScreen";
import surahCatalog from "./surahCatalog.json";
import { defaultLanguage, languages, localeFor, translator } from "./i18n";
import { localizedSurahName, localizedLifeTopic, normalizeSurahSearch } from "./localizedContent";

function detectAppLanguage() {
 const locale=Intl.DateTimeFormat().resolvedOptions().locale;
 const settings=Platform.OS==="ios" ? NativeModules.SettingsManager?.settings : null;
 const deviceLocale=settings?.AppleLocale || NativeModules.I18nManager?.localeIdentifier || locale;
 return defaultLanguage(deviceLocale,settings?.AppleLanguages?.[0] || deviceLocale);
}

const QURAN_API = "https://api.alquran.cloud/v1";
const QURAN_WORDS_API = "https://api.quran.com/api/v4/verses/by_chapter";
const QURAN_WORD_AUDIO = "https://audio.qurancdn.com/";
const QURAN_AUDIO_API = "https://api.quran.com/api/v4";
const AYAH_AUDIO = "https://verses.quran.com/";
const supportsLockScreenControls = Platform.OS !== "android" || !isRunningInExpoGo();
let recitationAudioSession;
function prepareRecitationAudio() {
 recitationAudioSession ??= setAudioModeAsync({
  playsInSilentMode:true,
  shouldPlayInBackground:true,
  interruptionMode:"doNotMix",
 }).catch(error=>{
  recitationAudioSession=undefined;
  throw error;
 });
 return recitationAudioSession;
}

const SHOW_SUPPORT=false;
const GREEN = "#145b45";
const GOLD = "#e8ce96";
const MUSHAF_PALETTE={bg:"#fffefa",card:"#f7f2e6",text:"#171511",border:"#9a968d",accent:"#315346",soft:"#eae4d6"};
const SETTINGS_FONT_MIN=10;
const SETTINGS_FONT_MAX=40;
const FOCUS_FONT_MIN=10;
const FOCUS_FONT_MAX=56;
const FOCUS_FONT_SIZES=Array.from({length:FOCUS_FONT_MAX-FOCUS_FONT_MIN+1},(_,index)=>FOCUS_FONT_MIN+index);
const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";

const AYAH_END_SUFFIX=/\s*۝[٠-٩۰-۹0-9]*\s*$/u;

// Keep the inline badge in the Arabic run and attached to the last word.
const AYAH_END_JOIN="\u200f\u00a0\u2060";
const RTL_MARK="\u200f";

function AyahEnd({number,color}) {
 const digits=String(number).replace(/[0-9]/g,digit=>"٠١٢٣٤٥٦٧٨٩"[digit]);
 return <View style={styles.ayahEndSlot}>
  <View style={[styles.ayahEndRing,{borderColor:color}]}>
   <View style={[styles.ayahEndInnerRing,{borderColor:color}]}/>
   <View style={[styles.ayahEndFlourish,{borderColor:color,top:-2}]}/>
   <View style={[styles.ayahEndFlourish,{borderColor:color,bottom:-2}]}/>
   <Text style={[styles.ayahEndNumber,{color}]}>{digits}</Text>
  </View>
 </View>;
}

function hasOpeningBasmala(surah) {
 return surah!==1 && surah!==9;
}

function separateOpeningBasmala(text) {
 const opening=text.match(/^\s*(\S+\s+\S+\s+\S+\s+\S+)\s+(?=\S)/u);
 const plain=value=>value.replace(/[\p{Mark}ـ]/gu,"").replace(/ٱ/g,"ا").replace(/\s+/gu," ");
 return opening && plain(opening[1])===plain(BASMALA) ? text.slice(opening[0].length) : text;
}
const LIFE = [
 {icon:"sad-outline",bn:"মন খারাপ",en:"Feeling sad",ref:"94:5–6",url:"94/5",bnText:"নিশ্চয়ই কষ্টের সঙ্গে স্বস্তি রয়েছে।",enText:"Indeed, with hardship comes ease."},
 {icon:"alert-circle-outline",bn:"ভয় লাগছে",en:"Feeling afraid",ref:"20:46",url:"20/46",bnText:"ভয় করো না, আমি তোমাদের সঙ্গে আছি; আমি শুনি ও দেখি।",enText:"Do not fear. I am with you both; I hear and I see."},
 {icon:"hourglass-outline",bn:"ধৈর্য ধরতে চাই",en:"Seeking patience",ref:"2:153",url:"2/153",bnText:"নিশ্চয়ই আল্লাহ ধৈর্যশীলদের সঙ্গে আছেন।",enText:"Indeed, Allah is with those who are patient."},
 {icon:"leaf-outline",bn:"ক্ষমা চাই",en:"Seeking forgiveness",ref:"39:53",url:"39/53",bnText:"তোমরা আল্লাহর রহমত থেকে নিরাশ হয়ো না।",enText:"Do not despair of the mercy of Allah."},
 {icon:"briefcase-outline",bn:"ব্যবসা ও রিজিক",en:"Work and provision",ref:"65:2–3",url:"65/2",bnText:"যে আল্লাহকে ভয় করে, তিনি তার জন্য উত্তরণের পথ করে দেন।",enText:"Whoever is mindful of Allah, He will make a way out for them."},
 {icon:"heart-outline",bn:"কৃতজ্ঞতা",en:"Gratitude",ref:"14:7",url:"14/7",bnText:"তোমরা কৃতজ্ঞ হলে আমি অবশ্যই তোমাদের আরও দেব।",enText:"If you are grateful, I will surely give you more."}
];
const editions = { English:"en.sahih", Bangla:"bn.bengali", Urdu:"ur.jalandhry", Hindi:"hi.hindi" };

const RECITERS = {
 7:{label:"reciterName",path:"mishari_al_afasy/murattal"},
 2:{label:"reciterAbdulBasit",path:"abdul_baset/murattal"},
 9:{label:"reciterMinshawi",path:"siddiq_minshawi/murattal"},
 6:{label:"reciterHusary",path:"khalil_al_husary/murattal"},
};
const DEFAULT_RECITER=7;
const RECITER_IDS=[DEFAULT_RECITER,2,9,6];

function recitationSource(surah,reciterId) {
 return {uri:`https://download.quranicaudio.com/qdc/${RECITERS[reciterId].path}/${surah}.mp3`};
}

function recitationWords(file, isAyah) {
 const verses=isAyah ? [file] : file.timestamps || [];
 const words=verses.flatMap(verse=>(verse.segments || []).flatMap(segment=>{
  // Ayah clips use zero-based word ranges. Chapter files use one-based word positions.
  const [word,start,end]=isAyah ? [segment[0]+1,segment[2],segment[3]] : segment;
  return Number.isFinite(start) && Number.isFinite(end) && end>start
   ? [{verseKey:verse.verse_key,word,start,end}] : [];
 })).sort((first,second)=>first.start-second.start);
 let latestEnd=0;
 return words.map(word=>{
  latestEnd=Math.max(latestEnd,word.end);
  return {...word,latestEnd};
 });
}

function wordAtPlaybackTime(words, seconds) {
 const time=seconds*1000;
 let start=0,end=words.length;
 while(start<end) {
  const middle=Math.floor((start+end)/2);
  if(words[middle].start<=time) start=middle+1;
  else end=middle;
 }
 for(let index=start-1;index>=0 && words[index].latestEnd>time;index--) {
  if(words[index].end>time) return words[index];
 }
 return null;
}

function useReaderAudioStatus(player,timings) {
 const [status,setStatus]=useState(EMPTY_AUDIO_STATUS);
 const previousStatus=useRef(EMPTY_AUDIO_STATUS);
 useEffect(()=>{
  function update(event) {
   const {playing,isBuffering,timeControlStatus,didJustFinish,error}=event;
   const word=timings && playing && !isBuffering && !didJustFinish && !error
    ? wordAtPlaybackTime(timings,event.currentTime) : null;
   const previous=previousStatus.current;
   if(previous.playing===playing && previous.isBuffering===isBuffering &&
    previous.timeControlStatus===timeControlStatus && previous.didJustFinish===didJustFinish &&
    previous.error===error && previous.word===word && previous.timings===timings) return;
   const next={playing,isBuffering,timeControlStatus,didJustFinish,error,word,timings};
   previousStatus.current=next;
   setStatus(next);
  }
  const listener=player.addListener("playbackStatusUpdate",update);
  update(player.currentStatus);
  return ()=>listener.remove();
 },[player,timings]);
 return status;
}

const EMPTY_AUDIO_STATUS = {};
const EMPTY_VERSES = [];
const verseListOptions = {initialNumToRender:6,maxToRenderPerBatch:5,windowSize:5,updateCellsBatchingPeriod:32,removeClippedSubviews:false};
const readingWordCache=new WeakMap();

function readingAyahWords(ayah) {
 if(!ayah) return [];
 const cached=readingWordCache.get(ayah);
 if(cached) return cached;
 const words=(ayah.text || "").split(/\s+/u).filter(word=>/\p{Letter}/u.test(word))
  .map((text,index)=>({id:index+1,position:index+1,text_uthmani:text}));
 readingWordCache.set(ayah,words);
 return words;
}

function wordScrollTarget(top,height,viewport) {
 const offset=viewport.destination ?? viewport.offset;
 const margin=Math.min(24,viewport.height*0.08);
 if(top>=offset+margin && top+height<=offset+viewport.height-margin) return null;
 const maxOffset=Math.max(0,viewport.contentHeight-viewport.height);
 return Math.min(maxOffset,Math.max(0,top-(viewport.height-height)*0.4));
}

function Icon({name,size=21,color=GREEN}) { return <Ionicons name={name} size={size} color={color}/>; }
function Button({title,onPress,secondary=false,icon}) {
 const palette=useContext(ThemeContext);
 const color=secondary ? palette.accent : "#fff";
 return <TouchableOpacity onPress={onPress} style={[styles.button,secondary&&styles.buttonSecondary,{backgroundColor:secondary ? palette.soft : palette.primary}]}>
   {icon ? <Icon name={icon} color={color} size={18}/> : null}
   <Text style={[styles.buttonText,{color}]}>{title}</Text>
 </TouchableOpacity>;
}
function Card({children,style}) { return <View style={[styles.card,style]}>{children}</View>; }
function Section({title,children}) {
 const palette=useContext(ThemeContext);
 return <View style={styles.section}><Text style={[styles.sectionTitle,{color:palette.text}]}>{title}</Text>{children}</View>;
}
function ChoicePill({label,selected,onPress}) {
 const palette=useContext(ThemeContext);
 return <TouchableOpacity accessibilityRole="button" accessibilityState={{selected}} onPress={onPress}
  style={[styles.pill,{backgroundColor:selected ? palette.primary : palette.soft,borderColor:selected ? palette.accent : "transparent"}]}>
  <Text style={[styles.pillText,{color:selected ? "#fff" : palette.accent}]}>{label}</Text>
 </TouchableOpacity>;
}

export default function App() {
 return <SafeAreaProvider initialMetrics={initialWindowMetrics}><QuranGlobal/></SafeAreaProvider>;
}

function QuranGlobal() {
 const [routes,setRoutes] = useState([{page:"home"}]);
 const route=routes[routes.length-1];
 const page=route.page;
 const [exitPromptOpen,setExitPromptOpen] = useState(false);
 const [language,setLanguage] = useState(detectAppLanguage);
 const [languageReady,setLanguageReady] = useState(false);
 const locale=localeFor(language);
 const t=useMemo(()=>translator(language),[language]);
 const currentTranslation=useRef(t);
 currentTranslation.current=t;
 const [dark,setDark] = useState(false);
 const [surahs,setSurahs] = useState(surahCatalog);
 const [query,setQuery] = useState("");
 const [selectedSurah,setSelected] = useState(1);
 const selected=page==="read" ? route.value : selectedSurah;
 const [readerResult,setReaderResult] = useState(null);
 const [readerRetry,setReaderRetry] = useState(0);
 const readerKey=`${selected}:${language}:${readerRetry}`;
 const readerReady=readerResult?.key===readerKey;
 const verses=readerReady ? readerResult.verses : EMPTY_VERSES;
 const loading=page==="read" && !readerReady;
 const error=readerReady && readerResult.error;
 const [saved,setSaved] = useState([]);
 const [fontSize,setFontSize] = useState(30);
 const [focusFontOverride,setFocusFontOverride] = useState(null);
 const [focusFontPickerOpen,setFocusFontPickerOpen] = useState(false);
 const focusFontSize=focusFontOverride ?? fontSize;
 const [lifeTopic,setLifeTopic] = useState(0);
 const [donationCurrency,setDonationCurrency] = useState("BDT");
 const [donationAmount,setDonationAmount] = useState("100");
 const [donationMethod,setDonationMethod] = useState("bKash");
 const [lastRead,setLastRead] = useState({surah:1,ayah:1});

 const audioPlayer = useAudioPlayer(null,{updateInterval:75});
 const wordPlayer = useAudioPlayer(null);
 const previewPlayer = useAudioPlayer(null);
 useEffect(()=>{
  if(page==="settings") return ()=>previewPlayer.pause();
 },[page,previewPlayer]);
 const focusPlayer = useAudioPlayer(null,{updateInterval:75});
 const [arabicFocus,setArabicFocus] = useState(false);
 const [readerMode,setReaderMode] = useState(null);
 const [reciteOption,setReciteOption] = useState("ayah");
 const [spellingTarget,setSpellingTarget] = useState(null);
 const [spellingMarks,setSpellingMarks] = useState({});
 const [listenOption,setListenOption] = useState(null);
 const [voiceVerse,setVoiceVerse] = useState(null);
 const [spellWords,setSpellWords] = useState(true);
 const spellingRequest = useRef(null);
 const wordInterruption = useRef(null);
 const [focusTrack,setFocusTrack] = useState(null);
 const [focusPending,setFocusPending] = useState(null);
 const [focusError,setFocusError] = useState(false);
 const focusRequest = useRef(null);
 const readerScroll = useRef(null);
 const focusScroll = useRef(null);
 const listenTouchHeld=useRef(false);
 const wordScroll = useRef({view:null,frame:null,retry:null,index:-1,attempts:0});
 const readerViewport = useRef({offset:0,height:0,contentHeight:0,destination:null});
 const focusViewport = useRef({offset:0,height:0,contentHeight:0,destination:null});
 const [wordVerses,setWordVerses] = useState({});
 const [activeWord,setActiveWord] = useState(null);
 const [wordLoadError,setWordLoadError] = useState(false);
 const verseActions=useRef(null);
 const [wordReload,setWordReload] = useState(0);
 const [reciterId,setReciterId] = useState(DEFAULT_RECITER);
 const reciterName=t(RECITERS[reciterId].label);
 const [chapterTiming,setChapterTiming] = useState(null);
 const preparedSurah = useRef(null);
 const [requestedSurah,setRequestedSurah] = useState(null);
 const [playbackCommand,setPlaybackCommand] = useState(null);
 const audioStatus=useReaderAudioStatus(audioPlayer,page==="read" && requestedSurah===selected && chapterTiming?.reciterId===reciterId && chapterTiming.surah===selected ? chapterTiming.words : null);
 const focusStatus=useReaderAudioStatus(focusPlayer,focusTrack?.words);
 const wordAudioStatus=useReaderAudioStatus(wordPlayer);
 useEffect(()=>{
  const subscription=wordPlayer.addListener("playbackStatusUpdate",status=>{
   const pending=wordInterruption.current;
   if(pending?.recording && (status.didJustFinish || status.error)) {
    pending.recording=false;
    pending.finished=true;
    pending.resume();
   }
  });
  return ()=>{
   subscription.remove();
   const pending=wordInterruption.current;
   if(pending) clearTimeout(pending.timer);
   wordInterruption.current=null;
  };
 },[wordPlayer]);
 const canPrepareAudio = page==="read" || page==="audio";
 const audioError = audioStatus.error;
 const selectedAudioRequested = requestedSurah===selected;
 const chapterIsPlaying = requestedSurah!==null && !audioError && !audioStatus.didJustFinish &&
  (playbackCommand?.status===audioStatus
   ? playbackCommand.playing
   : audioStatus.playing || audioStatus.timeControlStatus==="waitingToPlayAtSpecifiedRate");
 const canPauseAudio = selectedAudioRequested && chapterIsPlaying;
 const isAudioBuffering = canPauseAudio && (!audioStatus.playing || audioStatus.isBuffering);
 const canResumeAudio=selectedAudioRequested && !audioError && !audioStatus.didJustFinish && !canPauseAudio;
 const playbackTitle=t(canPauseAudio ? "pause" : canResumeAudio ? "resume" : "playSurah");
 const playbackIcon = canPauseAudio ? "pause" : "play";
 const audioMessage=t(selectedAudioRequested && audioError ? "audioError"
  : isAudioBuffering ? "buffering" : canPauseAudio ? "playing" : canResumeAudio ? "paused" : RECITERS[reciterId].label);
 const isDark = dark;
 const palette = isDark ? darkColors : lightColors;
 const inArabicFocus = page==="read" && arabicFocus;
 const listeningMode=page==="read" && readerMode==="listen";
 const checkingRecitation=page==="read" && readerMode==="recite";
 const recitation=useRecitationCheck(checkingRecitation);
 const voiceBusy=recitation.phase!=="idle";
 const checkingSpelling=checkingRecitation && reciteOption==="word";
 const spellingFeedback=checkingSpelling && spellingTarget?.key===recitation.key ? recitation.feedback : null;
 useEffect(()=>{
  if(!spellingFeedback?.final) return;
  const {verseKey,position}=spellingTarget;
  setSpellingMarks(previous=>({...previous,[verseKey]:{
   ...previous[verseKey],[position]:spellingFeedback.matched[0] ? "match" : "review",
  }}));
 },[spellingFeedback,spellingTarget]);
 const activeVoiceVerse=recitation.whole ? recitation.active?.key : voiceVerse;
 const voiceAyah=activeVoiceVerse ? verses.find(ayah=>`${selected}:${ayah.numberInSurah}`===activeVoiceVerse) : null;
 const voiceWords=voiceAyah ? readingAyahWords(voiceAyah) : null;
 const voiceFeedback=voiceVerse===recitation.key ? recitation.feedback : null;
 const voiceWord=useMemo(()=>{
  if(!checkingRecitation || !voiceWords?.length) return null;
  if(recitation.whole) return recitation.active ? {verseKey:recitation.active.key,word:recitation.active.position} : null;
  const matches=voiceFeedback?.matched;
  const firstReview=voiceFeedback?.final ? matches.indexOf(false) : -1;
  const index=firstReview>=0 ? firstReview : Math.max(0,matches?.lastIndexOf(true) ?? 0);
  return {verseKey:voiceVerse,word:voiceWords[index]?.position};
 },[checkingRecitation,recitation.active,recitation.whole,voiceFeedback,voiceVerse,voiceWords]);
 const focusIsPlaying = focusStatus.playing || focusStatus.timeControlStatus==="waitingToPlayAtSpecifiedRate";
 const activeFocusTrack=focusTrack && focusIsPlaying && !focusStatus.error && !focusStatus.didJustFinish ? focusTrack : null;
 const focusHighlight=focusTrack && Number(focusTrack.key.split(":")[0])===selected &&
  focusStatus.timings===focusTrack.words ? focusStatus.word : null;
 const readerHighlight=canPauseAudio && chapterTiming?.reciterId===reciterId && chapterTiming.surah===selected && audioStatus.timings===chapterTiming.words
  ? audioStatus.word : null;
 const playbackWord=focusHighlight || readerHighlight;
 const scrollingWord=checkingRecitation ? voiceWord : playbackWord;
 const scrollingVerseKey=scrollingWord?.verseKey;
 const scrollingWords=checkingRecitation ? voiceWords : wordVerses[scrollingWord?.verseKey];
 const scrollingWordReady=Boolean(scrollingWord && scrollingWords?.some(word=>word.position===scrollingWord.word));

 const bindHighlightedWord=useCallback(view=>{
  const request=wordScroll.current;
  cancelAnimationFrame(request.frame);
  request.view=view;
  if(!view || listenTouchHeld.current) return;
  clearTimeout(request.retry);
  request.frame=requestAnimationFrame(()=>{
   if(listenTouchHeld.current) return;
   const list=(inArabicFocus ? focusScroll : readerScroll).current;
   const viewport=(inArabicFocus ? focusViewport : readerViewport).current;
   const content=list?.getNativeScrollRef()?.getInnerViewRef?.();
   if(!content) return;
   view.measureLayout(content,(_x,top,_width,height)=>{
    if(listenTouchHeld.current || request.view!==view || !viewport.height) return;
    const target=wordScrollTarget(top,height,viewport);
    if(target===null || Math.abs(target-(viewport.destination ?? viewport.offset))<2) return;
    viewport.destination=target;
    list.scrollToOffset({offset:target,animated:true});
   },()=>{});
  });
 },[inArabicFocus]);

 const recoverWordScroll=useCallback(({index,averageItemLength})=>{
  const request=wordScroll.current;
  if(listenTouchHeld.current || request.index!==index || request.attempts>=3) return;
  request.attempts++;
  const list=(inArabicFocus ? focusScroll : readerScroll).current;
  list?.scrollToOffset({offset:averageItemLength*index,animated:false});
  request.retry=setTimeout(()=>{
   if(!listenTouchHeld.current && request.index===index && !request.view) list?.scrollToIndex({index,viewPosition:0.35,animated:false});
  },120);
 },[inArabicFocus]);

 useEffect(()=>{
  if(page!=="read") return;
  const controller=new AbortController();
  fetch(`${QURAN_AUDIO_API}/chapter_recitations/${reciterId}/${selected}?segments=true`,{
   signal:controller.signal,headers:{Accept:"application/json"},
  })
   .then(response=>response.ok ? response.json() : null)
   .then(data=>{
    const file=data?.audio_file;
    if(!controller.signal.aborted && file?.audio_url===recitationSource(selected,reciterId).uri) {
     setChapterTiming({surah:selected,reciterId,file,words:recitationWords(file,false)});
    }
   })
   .catch(()=>{});
  return ()=>controller.abort();
 },[page,reciterId,selected]);

 useEffect(()=>{
  const viewport=(inArabicFocus ? focusViewport : readerViewport).current;
  listenTouchHeld.current=false;
  viewport.offset=0;
  viewport.destination=null;
  const request=wordScroll.current;
  return ()=>{
   clearTimeout(request.retry);
   request.index=-1;
  };
 },[inArabicFocus,page,selected]);

 useEffect(()=>{
  const request=wordScroll.current;
  clearTimeout(request.retry);
  request.index=-1;
  if(listenTouchHeld.current || page!=="read" || !scrollingWordReady || request.view) return;
  const index=verses.findIndex(verse=>`${selected}:${verse.numberInSurah}`===scrollingVerseKey);
  if(index<0) return;
  request.index=index;
  request.attempts=0;
  const list=(inArabicFocus ? focusScroll : readerScroll).current;
  list?.scrollToIndex({index,viewPosition:0.35,animated:false});
 },[inArabicFocus,page,scrollingVerseKey,scrollingWordReady,selected,verses]);

 useEffect(()=>{
  if(focusStatus.didJustFinish) {
   if(supportsLockScreenControls) focusPlayer.clearLockScreenControls();
   setFocusTrack(null);
  }
 },[focusPlayer,focusStatus.didJustFinish]);

 useEffect(()=>()=>{
  focusRequest.current?.abort();
  cancelSpelling();
 },[]);

 useEffect(()=>{
  if(Platform.OS!=="android") return;
  const subscription=BackHandler.addEventListener("hardwareBackPress",()=>{
   if(inArabicFocus || routes.length>1) goBack();
   else confirmExit();
   return true;
  });
  return ()=>subscription.remove();
 },[inArabicFocus,page,routes.length,language,focusPlayer,wordPlayer,activeFocusTrack,recitation.cancel]);

 useEffect(()=>{
  if(page!=="read") return;
  const controller=new AbortController();
  const edition=editions[language];
  const quranEdition=edition ? `quran-uthmani,${edition}` : "quran-uthmani";
  fetchJson(`${QURAN_API}/surah/${selected}/editions/${quranEdition}`,{signal:controller.signal})
   .then(([arabic,translated])=>{
    if(!controller.signal.aborted) setReaderResult({
     key:readerKey,
     verses:arabic.ayahs.map((ayah,index)=>({
      ...ayah,
      text:ayah.numberInSurah===1 && hasOpeningBasmala(selected) ? separateOpeningBasmala(ayah.text) : ayah.text,
      translation:translated?.ayahs[index]?.text||"",
     })),
     error:false,
    });
   })
   .catch(()=>{
    if(!controller.signal.aborted) setReaderResult({
     key:readerKey,
     verses:[],
     error:true,
    });
   });
  return ()=>controller.abort();
 },[language,page,readerKey,selected]);

 useEffect(()=>{
  cancelSpelling();
  wordPlayer.pause();
  setActiveWord(null);
  setWordVerses({});
  setWordLoadError(false);
  if(page!=="read") return;
  const controller=new AbortController();

  async function loadWords() {
   let nextPage=1;
   try {
    while(nextPage && !controller.signal.aborted) {
     const response=await fetch(`${QURAN_WORDS_API}/${selected}?words=true&language=${locale}&word_fields=text_uthmani&per_page=50&page=${nextPage}`,{
      headers:{Accept:"application/json"},
      signal:controller.signal,
     });
     if(!response.ok) throw new Error(`Word data request failed (${response.status})`);
     const data=await response.json();
     if(controller.signal.aborted) return;
     const batch=Object.fromEntries(data.verses.map(verse=>[
      verse.verse_key,
      verse.words.filter(word=>word.char_type_name==="word" && word.text_uthmani),
     ]));
     setWordVerses(previous=>({...previous,...batch}));
     nextPage=data.pagination.next_page;
    }
   } catch {
    if(!controller.signal.aborted) setWordLoadError(true);
   }
  }

  loadWords();
  return ()=>controller.abort();
 },[locale,page,selected,wordPlayer,wordReload]);

 useEffect(()=>{
  prepareRecitationAudio().catch(error=>console.warn("Could not configure background audio",error));
 },[]);

 useEffect(()=>{
  if(!canPrepareAudio || (requestedSurah!==null && !audioError) || preparedSurah.current===`${reciterId}:${selected}`) return;
  try {
   audioPlayer.replace(recitationSource(selected,reciterId));
   preparedSurah.current=`${reciterId}:${selected}`;
  } catch {
   preparedSurah.current=null;
  }
 },[audioError,audioPlayer,canPrepareAudio,reciterId,requestedSurah,selected]);

 useEffect(()=>{
  if(audioStatus.didJustFinish) {
   if(supportsLockScreenControls) audioPlayer.clearLockScreenControls();
   setRequestedSurah(null);
  }
 },[audioPlayer,audioStatus.didJustFinish]);

 useEffect(() => {
  (async()=>{
   try {
    const raw = await AsyncStorage.multiGet(["qg_saved","qg_dark","qg_language","qg_language_override","qg_lastread","qg_font_size","qg_reciter"]);
    const map = Object.fromEntries(raw);
    const storedReciter=Number(map.qg_reciter);
    if(RECITER_IDS.includes(storedReciter)) setReciterId(storedReciter);
    const storedSize=Number(map.qg_font_size);
    if(Number.isInteger(storedSize) && storedSize>=SETTINGS_FONT_MIN && storedSize<=SETTINGS_FONT_MAX) setFontSize(storedSize);
    if(map.qg_saved) setSaved(JSON.parse(map.qg_saved));
    if(map.qg_dark) setDark(map.qg_dark==="true");
    const override=map.qg_language_override || (map.qg_language!=="English" ? map.qg_language : null);
    if(languages.includes(override)) setLanguage(override);
    if(map.qg_lastread) setLastRead(JSON.parse(map.qg_lastread));
   } catch(e) {}
   finally { setLanguageReady(true); }
  })();
  fetchSurahs();
 },[]);

 useEffect(()=>{ AsyncStorage.setItem("qg_saved",JSON.stringify(saved)).catch(()=>{}); },[saved]);
 useEffect(()=>{
  if(!languageReady) return;
  Appearance.setColorScheme?.(dark ? "dark" : "light");
  AsyncStorage.setItem("qg_dark",String(dark)).catch(()=>{});
 },[dark,languageReady]);
 useEffect(()=>{
  if(languageReady) AsyncStorage.setItem("qg_font_size",String(fontSize)).catch(()=>{});
 },[fontSize,languageReady]);
 function chooseLanguage(value) {
  setLanguage(value);
  AsyncStorage.setItem("qg_language_override",value).catch(()=>{});
 }
 useEffect(()=>{ AsyncStorage.setItem("qg_lastread",JSON.stringify(lastRead)).catch(()=>{}); },[lastRead]);

 useEffect(()=>{
  if(!supportsLockScreenControls || requestedSurah===null) return;
  audioPlayer.updateLockScreenMetadata({
   title:surahName(surahs.find(item=>item[0]===requestedSurah),requestedSurah),
   artist:reciterName,
   albumTitle:t("brand"),
  });
 },[language]);

 async function fetchJson(url,options) {
  const response = await fetch(url,options);
  if(!response.ok) throw new Error(`Network error (${response.status})`);
  const json = await response.json();
  if(json.code && json.code!==200) throw new Error(json.status||"API request failed");
  return json.data;
 }
 async function fetchSurahs() {
  try {
   const data = await fetchJson(`${QURAN_API}/surah`);
   if(data.length===surahCatalog.length && data.every((surah,index)=>surah.number===index+1)) {
    setSurahs(data.map(s=>[s.number,s.englishName,s.name,s.numberOfAyahs]));
   }
  } catch(e) { /* Keep bundled fallback list available offline. */ }
 }
 function openSurah(number) {
  setSelected(number);
  go("read",number);
  setLastRead({surah:number,ayah:1});
 }
 function showMessage(titleKey,detailKey,values) {
  const translate=currentTranslation.current;
  Alert.alert(translate(titleKey),translate(detailKey,values),[{text:translate("ok")}]);
 }
 function toggleSurahPlayback() {
  return playSurah(selected,true);
 }
 async function playSurah(number,toggle=false) {
  cancelWordResume();
  try {
   if(requestedSurah===number && chapterIsPlaying) {
    if(!toggle) return;
    audioPlayer.pause();
    setPlaybackCommand({status:audioStatus,playing:false});
    return;
   }
   await prepareRecitationAudio();
   if(focusTrack || focusPending) stopFocusPlayback();
   cancelSpelling();
   wordPlayer.pause();
   setActiveWord(null);
   if(preparedSurah.current!==`${reciterId}:${number}` || audioError) {
    audioPlayer.replace(recitationSource(number,reciterId));
    preparedSurah.current=`${reciterId}:${number}`;
   } else if(audioStatus.didJustFinish || (audioPlayer.duration>0 && audioPlayer.currentTime>=audioPlayer.duration)) {
    await audioPlayer.seekTo(0);
   }
   if(supportsLockScreenControls) {
    audioPlayer.setActiveForLockScreen(true,{
     title:surahName(surahs.find(surah=>surah[0]===number),number),
     artist:reciterName,
     albumTitle:t("brand"),
    });
   }
   audioPlayer.play();
   setPlaybackCommand({status:audioStatus,playing:true});
   setRequestedSurah(number);
  } catch(e) {
   preparedSurah.current=null;
   setRequestedSurah(null);
   showMessage("audioTitle","audioError");
  }
 }
 function playWord(verseKey,word) {
  if(checkingSpelling) {
   if(voiceBusy) return;
   if(!recitation.available) {
    showMessage("surahVoiceMode","readCheckBuild");
    return;
   }
   const prompt=describeArabicSpelling(word.text_uthmani,locale);
   if(!prompt) return;
   const key=`${verseKey}:${word.position}`;
   setSpellingTarget({key,verseKey,position:word.position,prompt});
   setSpellingMarks(previous=>({...previous,[verseKey]:{...previous[verseKey],[word.position]:null}}));
   recitation.startSpelling(key,prompt,locale,async()=>{
    await cancelSpelling();
    wordPlayer.pause();
   });
   return;
  }
  if(checkingRecitation) return;
  const stopped=cancelSpelling();
  const previous=wordInterruption.current;
  const focusChapter=activeFocusTrack?.key===String(selected);
  const resumePlayer=previous?.player ?? (focusChapter ? focusPlayer : chapterIsPlaying ? audioPlayer : null);
  cancelWordResume();
  if(resumePlayer) {
   const pending={player:resumePlayer,finished:false,delayElapsed:false,recording:false};
   pending.resume=()=>{
    if(wordInterruption.current!==pending || !pending.delayElapsed || !pending.finished) return;
    wordInterruption.current=null;
    setActiveWord(null);
    try {
     resumePlayer.play();
     if(resumePlayer===audioPlayer) setPlaybackCommand(null);
    } catch {
     showMessage("audioTitle","audioError");
    }
   };
   pending.timer=setTimeout(()=>{
    pending.delayElapsed=true;
    pending.resume();
   },3000);
   wordInterruption.current=pending;
  }
  if(resumePlayer===focusPlayer) focusPlayer.pause();
  else if(listeningMode && listenOption==="word" && (focusTrack || focusPending)) stopFocusPlayback();
  const spelling=listeningMode && listenOption==="word" && spellWords ? describeArabicSpelling(word.text_uthmani,locale) : "";
  const picked={verseKey,word,spelling};
  setActiveWord(picked);
  try {
   wordPlayer.pause();
   if(requestedSurah!==null) {
    audioPlayer.pause();
    setPlaybackCommand({status:audioStatus,playing:false});
   }
   if(spelling) speakSpelling(picked,stopped);
   else playWordRecording(picked);
  } catch {
   setActiveWord({...picked,audioFailed:true});
   finishWordPlayback();
  }
 }
 function cancelWordResume() {
  const pending=wordInterruption.current;
  if(pending) clearTimeout(pending.timer);
  wordInterruption.current=null;
 }
 function finishWordPlayback() {
  const pending=wordInterruption.current;
  if(!pending) return;
  pending.recording=false;
  pending.finished=true;
  pending.resume();
 }
 function cancelSpelling() {
  if(!spellingRequest.current) return;
  spellingRequest.current=null;
  return Speech.stop().catch(()=>{});
 }
 function playWordRecording(picked) {
  if(!picked.word.audio_url) {
   finishWordPlayback();
   return;
  }
  try {
   wordPlayer.replace({uri:QURAN_WORD_AUDIO+picked.word.audio_url.replace(/^\/+/, "")});
   if(wordInterruption.current) wordInterruption.current.recording=true;
   wordPlayer.play();
  } catch {
   setActiveWord({...picked,audioFailed:true});
   finishWordPlayback();
  }
 }
 async function speakSpelling(picked,stopped) {
  const request={};
  spellingRequest.current=request;
  function finish(unavailable) {
   if(spellingRequest.current!==request) return;
   spellingRequest.current=null;
   const result=unavailable ? {...picked,speechUnavailable:true} : picked;
   setActiveWord(result);
   playWordRecording(result);
  }
  try {
   await stopped;
   if(spellingRequest.current!==request) return;
   const voices=await getPracticeVoices();
   if(spellingRequest.current!==request) return;
   const spoken=await speakPracticeText(picked.spelling,rankSpellingVoices(voices,locale),{
    rate:0.94,isCurrent:()=>spellingRequest.current===request,
   });
   if(spoken && picked.word.audio_url) await pauseBetweenParts();
   finish(!spoken);
  } catch {
   finish(true);
  }
 }
 function stopFocusPlayback() {
  focusRequest.current?.abort();
  focusRequest.current=null;
  focusPlayer.pause();
  if(supportsLockScreenControls) focusPlayer.clearLockScreenControls();
  setFocusTrack(null);
  setFocusPending(null);
  setFocusError(false);
 }
 function stopHomePlayback() {
  cancelWordResume();
  if(activeFocusTrack) {
   stopFocusPlayback();
   return;
  }
  audioPlayer.pause();
  if(supportsLockScreenControls) audioPlayer.clearLockScreenControls();
  audioPlayer.replace(null);
  preparedSurah.current=null;
  setRequestedSurah(null);
  setPlaybackCommand(null);
 }
 function chooseReciter(id) {
  stopFocusPlayback();
  audioPlayer.pause();
  if(supportsLockScreenControls) audioPlayer.clearLockScreenControls();
  cancelWordResume();
  cancelSpelling();
  wordPlayer.pause();
  preparedSurah.current=null;
  setRequestedSurah(null);
  setPlaybackCommand(null);
  if(id!==reciterId) {
   setReciterId(id);
   AsyncStorage.setItem("qg_reciter",String(id)).catch(()=>{});
  }
  try {
   previewPlayer.pause();
   previewPlayer.replace(recitationSource(1,id));
   previewPlayer.play();
  } catch {
   showMessage("audioTitle","audioError");
  }
 }
 function resetReaderMode() {
  cancelWordResume();
  recitation.cancel();
  setReaderMode(null);
  setReciteOption("ayah");
  setSpellingTarget(null);
  setSpellingMarks({});
  setVoiceVerse(null);
  setListenOption(null);
  if(!activeFocusTrack) stopFocusPlayback();
  setArabicFocus(false);
 }
 function openVoiceMode() {
  cancelWordResume();
  if(checkingRecitation) return;
  stopFocusPlayback();
  cancelSpelling();
  wordPlayer.pause();
  if(requestedSurah!==null) {
   audioPlayer.pause();
   setPlaybackCommand({status:audioStatus,playing:false});
  }
  setActiveWord(null);
  setListenOption(null);
  setReaderMode("recite");
 }
 function openListenMode() {
  if(listeningMode) return;
  recitation.cancel();
  setActiveWord(null);
  setReaderMode("listen");
  setVoiceVerse(null);
  setListenOption("full");
 }
 function chooseListenOption(option) {
  cancelWordResume();
  if(option===listenOption) return;
  stopFocusPlayback();
  cancelSpelling();
  wordPlayer.pause();
  if(option!=="full" && selectedAudioRequested) {
   audioPlayer.pause();
   setPlaybackCommand({status:audioStatus,playing:false});
  }
  setActiveWord(null);
  setListenOption(option);
 }
 function checkAyah(verseKey) {
  if(voiceBusy) return;
  if(!recitation.available) {
   showMessage("surahVoiceMode","readCheckBuild");
   return;
  }
  const ayah=verses.find(item=>`${selected}:${item.numberInSurah}`===verseKey);
  const expected=readingAyahWords(ayah);
  if(!expected.length) {
   showMessage("surahVoiceMode","readCheckWaitingText");
   return;
  }
  setVoiceVerse(verseKey);
  recitation.start(verseKey,expected.map(word=>word.text_uthmani),async()=>{
   await cancelSpelling();
   wordPlayer.pause();
  });
 }
 function checkFullSurah() {
  if(voiceBusy) return;
  if(!recitation.available) {
   showMessage("surahVoiceMode","readCheckBuild");
   return;
  }
  const ayahs=verses.map(ayah=>({
   key:`${selected}:${ayah.numberInSurah}`,words:readingAyahWords(ayah).map(word=>word.text_uthmani),
  })).filter(ayah=>ayah.words.length);
  if(!ayahs.length) return;
  setVoiceVerse(null);
  recitation.startSurah(ayahs,async()=>{
   await cancelSpelling();
   wordPlayer.pause();
  });
 }
 function nextVoiceAyah() {
  const index=verses.findIndex(ayah=>`${selected}:${ayah.numberInSurah}`===voiceVerse);
  const next=verses[index+1];
  if(voiceBusy || !next) return;
  recitation.cancel();
  setVoiceVerse(`${selected}:${next.numberInSurah}`);
 }
 async function toggleFocusPlayback(verseKey=null) {
  cancelWordResume();
  const trackKey=verseKey || String(selected);
  if(focusPending===trackKey) {
   stopFocusPlayback();
   return;
  }
  try {
   setFocusError(false);
   if(focusTrack?.key===trackKey && !focusStatus.error && !focusStatus.didJustFinish) {
    if(focusIsPlaying) focusPlayer.pause();
    else {
     cancelSpelling();
     wordPlayer.pause();
     focusPlayer.play();
    }
    return;
   }

   stopFocusPlayback();
   cancelSpelling();
   wordPlayer.pause();
   audioPlayer.pause();
   if(requestedSurah!==null) setPlaybackCommand({status:audioStatus,playing:false});
   setActiveWord(null);
   const controller=new AbortController();
   focusRequest.current=controller;
   setFocusPending(trackKey);
   const endpoint=verseKey ? `recitations/${reciterId}/by_ayah/${verseKey}?fields=segments` : `chapter_recitations/${reciterId}/${selected}?segments=true`;
   try {
    let file;
    if(!verseKey && chapterTiming?.reciterId===reciterId && chapterTiming.surah===selected) file=chapterTiming.file;
    else {
     const response=await fetch(`${QURAN_AUDIO_API}/${endpoint}`,{signal:controller.signal,headers:{Accept:"application/json"}});
     if(!response.ok) throw new Error(`Recitation request failed (${response.status})`);
     const data=await response.json();
     file=verseKey ? data.audio_files?.[0] : data.audio_file;
    }
    if(controller.signal.aborted) return;
    const uri=verseKey && file?.url ? new URL(file.url,AYAH_AUDIO).href : file?.audio_url;
    if(!uri) throw new Error("Recitation audio unavailable");
    await prepareRecitationAudio();
    if(controller.signal.aborted) return;
    const words=recitationWords(file,Boolean(verseKey));
    focusPlayer.replace({uri});
    if(supportsLockScreenControls) {
     focusPlayer.setActiveForLockScreen(true,{
      title:surahName(surahs.find(surah=>surah[0]===selected),selected),
      artist:reciterName,
     });
    }
    setFocusTrack({key:trackKey,words});
    focusPlayer.play();
   } catch {
    if(!controller.signal.aborted) setFocusError(true);
   } finally {
    if(focusRequest.current===controller) {
     focusRequest.current=null;
     setFocusPending(null);
    }
   }
  } catch {
   setFocusError(true);
  }
 }
 function toggleBookmark(surah,ayah) {
  const key=`${surah}:${ayah}`;
  setSaved(prev=>prev.includes(key)?prev.filter(x=>x!==key):[...prev,key]);
 }
 const filteredSurahs = useMemo(()=>{
  const search=normalizeSurahSearch(query);
  return surahs.filter(surah=>normalizeSurahSearch(`${surah[0]} ${surah[1]} ${surah[2]} ${surahName(surah)}`).includes(search));
 },[language,surahs,query]);
 const title = {home:t("home"),quran:t("quran"),saved:t("saved"),settings:t("settings")};
 const nav = [
  ["home","home-outline",title.home],["quran","book-outline",title.quran],
  ["saved","heart-outline",title.saved],["settings","settings-outline",title.settings]
 ];
 const rtl=locale==="ar" || locale==="ur";
 const rootStyle=[styles.root,{backgroundColor:palette.bg,direction:rtl ? "rtl" : "ltr"}];
 const textStyle={color:palette.text};
 const cardStyle={backgroundColor:palette.card,borderColor:palette.border};
 function go(nextPage,value,replace=false) {
  if(page==="read" && (nextPage!=="read" || value!==selected)) resetReaderMode();
  setRoutes(previous=>{
   const current=previous[previous.length-1];
   if(current.page===nextPage && current.value===value) return previous;
   if(nextPage==="home") return previous.slice(0,1);
   const history=replace && current.page===nextPage && previous.length>1 ? previous.slice(0,-1) : previous;
   return [...history,{page:nextPage,value}];
  });
 }
 function goBack() {
  if(inArabicFocus) {
   setArabicFocus(false);
   return;
  }
  if(page==="read") resetReaderMode();
  setRoutes(previous=>previous.length>1 ? previous.slice(0,-1) : previous);
 }
 function confirmExit() {
  setExitPromptOpen(true);
 }
 function dismissExit() {
  setExitPromptOpen(false);
 }
 function renderExitPrompt() {
  return <Modal visible={exitPromptOpen} transparent animationType="fade"
   statusBarTranslucent navigationBarTranslucent onRequestClose={dismissExit}>
   <View style={[styles.exitOverlay,{direction:rtl ? "rtl" : "ltr",backgroundColor:palette.overlay}]}>
    <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={dismissExit}/>
    <View accessibilityViewIsModal style={[styles.exitCard,{backgroundColor:palette.card,borderColor:palette.border}]}>
     <View style={[styles.exitIcon,{backgroundColor:palette.soft}]}>
      <Icon name="log-out-outline" color={palette.accent} size={28}/>
     </View>
     <Text accessibilityRole="header" style={[styles.exitTitle,textStyle]}>{t("exitTitle")}</Text>
     <Text style={[styles.exitDescription,{color:palette.muted}]}>{t("exitHint")}</Text>
     <View style={styles.exitActions}>
      <Pressable accessibilityRole="button" onPress={()=>{dismissExit(); BackHandler.exitApp();}}
       style={({pressed})=>[styles.exitButton,{borderColor:palette.border},pressed&&styles.exitPressed]}>
       <Text style={[styles.exitButtonText,textStyle]}>{t("exit")}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={dismissExit}
       style={({pressed})=>[styles.exitButton,styles.exitStay,pressed&&styles.exitPressed]}>
       <Text style={[styles.exitButtonText,styles.exitStayText]}>{t("stay")}</Text>
      </Pressable>
     </View>
    </View>
   </View>
  </Modal>;
 }

 function surahName(surah,number=surah?.[0]) {
  return localizedSurahName(locale,surah) || t("surahNumber",{number});
 }
 function wordMeaning(word) {
  const names={en:"english",bn:"bengali",ar:"arabic",ur:"urdu",hi:"hindi"};
  return word.translation?.language_name?.toLowerCase()===names[locale] ? word.translation.text : "";
 }
 function renderHome() {
  const recent=surahs.find(item=>item[0]===lastRead.surah);
  const [focusSurah,focusAyah]=activeFocusTrack?.key.split(":").map(Number) ?? [];
  const playingSurah=focusSurah ?? (chapterIsPlaying ? requestedSurah : null);
  const playingName=playingSurah!==null ? surahName(surahs.find(item=>item[0]===playingSurah),playingSurah) : "";
  const playingStatus=activeFocusTrack ? focusStatus : audioStatus;
  return <ScrollView contentContainerStyle={styles.content}>
   {playingSurah!==null && <View style={[styles.homePlayer,cardStyle]}>
    <View style={styles.homePlayerInfo}>
     <View style={[styles.iconBubble,{backgroundColor:palette.soft}]}><Icon name="headset-outline" color={palette.accent}/></View>
     <View style={styles.flex}>
      <Text style={[styles.small,{color:palette.accent}]}>{t(!playingStatus.playing || playingStatus.isBuffering ? "buffering" : "playing")}</Text>
      <Text style={[styles.cardTitle,textStyle]}>{playingName}</Text>
      {focusAyah ? <Text style={[styles.small,{color:palette.muted}]}>{t("verseNumber",{number:focusAyah})}</Text> : null}
     </View>
    </View>
    <View style={styles.homePlayerActions}>
     <Pressable accessibilityRole="button" onPress={()=>{
      openSurah(playingSurah);
      if(activeFocusTrack) {
       setReaderMode("listen");
       setListenOption(focusAyah ? "ayah" : "full");
      }
     }} style={[styles.homePlayerButton,{backgroundColor:palette.soft}]}>
      <Icon name="book-outline" size={18} color={palette.accent}/>
      <Text style={[styles.homePlayerLabel,{color:palette.accent}]}>{t("openPlayingSurah")}</Text>
     </Pressable>
     <Pressable accessibilityRole="button" onPress={stopHomePlayback} style={[styles.homePlayerButton,{borderWidth:1,borderColor:palette.border}]}>
      <Icon name="stop" size={18} color={palette.text}/>
      <Text style={[styles.homePlayerLabel,textStyle]}>{t("stop")}</Text>
     </Pressable>
    </View>
   </View>}
   <Text style={[styles.eyebrow,{color:palette.muted}]}>{t("greeting")}</Text>
   <Text style={[styles.heading,textStyle]}>{t("dailyQuran")}</Text>
   <View style={[styles.hero,{backgroundColor:palette.hero}]}>
    <View pointerEvents="none" style={styles.heroDecoration}><Icon name="book-outline" size={74} color="#ffffff24"/></View>
    <Text style={styles.heroEyebrow}>{t("continueReading")}</Text>
    <Text style={styles.heroTitle}>{surahName(recent,lastRead.surah)}</Text>
    {recent?.[2] && locale!=="ar" ? <Text style={styles.heroSub}>{recent[2]}</Text> : null}
    <TouchableOpacity accessibilityRole="button" style={styles.heroButton} onPress={()=>openSurah(lastRead.surah)}><Icon name="book-outline" size={18} color="#173c32"/><Text style={styles.heroButtonText}>{t("readQuran")}</Text></TouchableOpacity>
   </View>
   <TouchableOpacity style={[styles.lifeEntry,cardStyle]} onPress={()=>go("life")}>
    <View style={[styles.iconBubble,{backgroundColor:palette.soft}]}><Icon name="leaf-outline" size={25} color={palette.accent}/></View>
    <View style={{flex:1}}><Text style={[styles.cardTitle,textStyle]}>{t("life")}</Text><Text style={[styles.small,{color:palette.muted}]}>{t("lifeHint")}</Text></View><Icon name={rtl ? "chevron-back" : "chevron-forward"} color={palette.accent}/>
   </TouchableOpacity>
   <Section title={t("explore")}>
    <View style={styles.grid}>
     {[
      ["book-outline",t("readQuran"),()=>go("quran")],["school-outline",t("qaida"),()=>go("qaida")],
      ["headset-outline",t("recitations"),()=>go("audio")],
      ["heart-outline",t("bookmarks"),()=>go("saved")]
     ].map(([ic,label,fn])=><TouchableOpacity key={label} style={[styles.tile,cardStyle]} onPress={fn}><View style={[styles.iconBubble,{backgroundColor:palette.soft}]}><Icon name={ic} color={palette.accent}/></View><Text style={[styles.tileText,textStyle]}>{label}</Text></TouchableOpacity>)}
    </View>
   </Section>
   {SHOW_SUPPORT && <View style={[styles.supportCard,{backgroundColor:palette.soft,borderColor:palette.border}]}>
    <Text style={[styles.cardTitle,textStyle]}>{t("support")}</Text>
    <Text style={[styles.body,{color:palette.muted}]}>{t("supportHint")}</Text>
    <Button title={t("supportMission")} onPress={()=>go("support")}/>
   </View>}
   <Section title={t("popularSurahs")}>{surahs.filter(s=>[1,2,18,36,55,67].includes(s[0])).map(s=><SurahRow key={s[0]} item={s} showArabic={locale!=="ar"} name={surahName(s)} verseCount={t("ayahCount",{number:s[3]})} onPress={()=>openSurah(s[0])} palette={palette}/>)}</Section>
  </ScrollView>;
 }

 function renderQuran() {
  return <View style={styles.flex}>
   <View style={styles.contentTop}><Text style={[styles.heading,textStyle]}>{t("holyQuran")}</Text><Text style={[styles.small,{color:palette.muted}]}>{t("quranSearchHint")}</Text>
    <View style={[styles.searchField,{backgroundColor:palette.soft,borderColor:palette.border}]}>
     <Icon name="search-outline" color={palette.accent} size={20}/>
     <TextInput value={query} onChangeText={setQuery} accessibilityLabel={t("searchSurah")}
      placeholder={t("searchSurah")} placeholderTextColor={palette.muted} returnKeyType="search"
      style={[styles.searchInput,{color:palette.text,textAlign:rtl ? "right" : "left"}]}/>
    </View>
   </View>
   <FlatList data={filteredSurahs} keyExtractor={x=>String(x[0])} contentContainerStyle={{paddingHorizontal:20,paddingBottom:22}} renderItem={({item})=><SurahRow item={item} showArabic={locale!=="ar"} name={surahName(item)} verseCount={t("ayahCount",{number:item[3]})} onPress={()=>openSurah(item[0])} palette={palette}/>}/>
  </View>;
 }
 function renderOpeningBasmala() {
  if(!verses.length || !hasOpeningBasmala(selected)) return null;
  return <Text accessibilityLanguage="ar" style={[styles.openingBasmala,{color:palette.accent}]}>{BASMALA}</Text>;
 }
 function renderSurahModes(onHeader=false) {
  return <View style={styles.surahModes}>
   {[
    {key:"listen",label:t("listenMode"),icon:"headset-outline",selected:listeningMode,onPress:openListenMode},
    {key:"recite",label:t("reciteMode"),icon:"mic-outline",selected:checkingRecitation,onPress:openVoiceMode},
   ].filter(mode=>!readerMode || mode.key===readerMode).map(mode=><Pressable key={mode.key} accessibilityRole="tab" accessibilityState={{selected:mode.selected}}
    onPress={mode.onPress} style={[styles.surahMode,{
     backgroundColor:mode.selected ? GOLD : onHeader ? palette.headerControl : palette.soft,
     borderColor:mode.selected ? GOLD : onHeader ? "transparent" : palette.border,
    }]}>
    <Icon name={mode.icon} size={19} color={mode.selected ? "#123f33" : onHeader ? "#fff" : palette.accent}/>
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.surahModeLabel,{color:mode.selected ? "#123f33" : onHeader ? "#fff" : palette.text}]}>{mode.label}</Text>
   </Pressable>)}
   {readerMode ? <Pressable accessibilityRole="button" onPress={()=>{
    cancelWordResume();
    recitation.cancel();
    cancelSpelling();
    wordPlayer.pause();
    setActiveWord(null);
    setReaderMode(null);
    setVoiceVerse(null);
    setSpellingTarget(null);
   }} style={[styles.surahMode,{backgroundColor:onHeader ? palette.headerControl : palette.soft,
    borderColor:onHeader ? "transparent" : palette.border}]}>
    <Icon name="swap-horizontal-outline" size={19} color={onHeader ? "#fff" : palette.accent}/>
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.surahModeLabel,{color:onHeader ? "#fff" : palette.text}]}>{t("changeSurahMode")}</Text>
   </Pressable> : null}
  </View>;
 }
 function renderRead() {
  const surah=surahs.find(item=>item[0]===selected);
  const surahTitle=surahName(surah,selected);
  const header=<>
   <View style={[styles.readerHeader,{backgroundColor:palette.header},isDark&&{borderWidth:1,borderColor:palette.border}]}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("back")} onPress={goBack} style={[styles.readerBack,{backgroundColor:palette.headerControl}]}>
     <Icon name={rtl ? "arrow-forward" : "arrow-back"} color="#fff"/>
    </TouchableOpacity>
    <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={styles.readerTitle}>{surahTitle}</Text>
    {surah?.[2] && locale!=="ar" ? <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={styles.readerArabicTitle}>{surah[2]}</Text> : null}
    {renderSurahModes(true)}
    <Pressable accessibilityRole="button" onPress={()=>setArabicFocus(true)}
     style={[styles.focusPlay,styles.readerFocusButton,{backgroundColor:palette.headerControl}]}>
     <Icon name="expand-outline" size={17} color="#fff"/>
     <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.verseReference,{color:"#fff"}]}>{t("focus")}</Text>
    </Pressable>
   </View>
   {renderSurahModeControls()}
   {loading?<ActivityIndicator size="large" color={palette.accent} style={{margin:35}}/>:null}
   {error?<View style={[styles.notice,{backgroundColor:palette.soft}]}><Text style={{color:palette.text}}>{t("readerError")}</Text><Button title={t("retry")} onPress={()=>setReaderRetry(value=>value+1)}/></View>:null}
   {listeningMode && !loading && verses.length>0 && !wordLoadError ? <Text style={[styles.verseReference,{color:palette.text,marginTop:10}]}>
    {Object.keys(wordVerses).length>0 ? t("wordTap") : t("wordsLoading")}
   </Text> : null}
   {listeningMode && wordLoadError ? <Button title={t("retryWords")} secondary onPress={()=>setWordReload(value=>value+1)}/> : null}
   {!loading&&!error&&!verses.length ? <Text style={[styles.body,textStyle]}>{t("chooseSurah")}</Text> : null}
   {renderOpeningBasmala()}
  </>;
  return <FlatList ref={readerScroll} key={selected} data={verses} keyExtractor={ayah=>String(ayah.number)}
   {...verseListOptions} {...wordViewportProps(readerViewport.current)} onScrollToIndexFailed={recoverWordScroll}
   contentContainerStyle={styles.content} ListHeaderComponent={header}
   renderItem={({item:ayah})=>renderReaderVerse(ayah,false)}/>;
 }
 function renderReaderVerse(ayah,compact) {
  const verseKey=`${selected}:${ayah.numberInSurah}`;
  const ownVoice=checkingRecitation;
  const showAyahControl=ownVoice && reciteOption==="ayah" || listeningMode && listenOption==="ayah";
  const activeVoice=ownVoice && activeVoiceVerse===verseKey;
  const picked=activeWord?.verseKey===verseKey ? activeWord : null;
  const highlight=playbackWord;
  const playingPosition=highlight?.verseKey===verseKey ? highlight.word : null;
  const ayahPending=ownVoice ? activeVoice && ["starting","processing"].includes(recitation.phase) : focusPending===verseKey;
  const ayahActive=focusTrack?.key===verseKey && !focusStatus.error;
  const ayahPlaying=ownVoice ? activeVoice && recitation.phase==="listening" : ayahActive && focusIsPlaying;
  return <ReaderVerse ayah={ayah} verseKey={verseKey} words={ownVoice ? readingAyahWords(ayah) : listeningMode || chapterIsPlaying || activeFocusTrack || wordInterruption.current ? wordVerses[verseKey] : undefined} palette={compact ? MUSHAF_PALETTE : palette}
   fontSize={compact ? focusFontSize : fontSize} compact={compact} pickedPosition={checkingSpelling && spellingTarget?.verseKey===verseKey ? spellingTarget.position : picked?.word.position} playingPosition={playingPosition}
   meaning={!compact && picked ? wordMeaning(picked.word) || t("noMeaning") : null}
   wordError={!compact && picked && (picked.audioFailed || !picked.word.audio_url || wordAudioStatus.error) ? t("noWordAudio") : null}
   bookmarked={!compact && saved.includes(verseKey)} ayahPending={ayahPending} ayahPlaying={ayahPlaying}
   spellingPrompt={checkingSpelling && spellingTarget?.verseKey===verseKey ? spellingTarget.prompt : null}
   ownVoice={ownVoice} voicePosition={activeVoice ? voiceWord?.word : null}
   showAyahControl={showAyahControl} wordPlayable={checkingSpelling ? !voiceBusy : !ownVoice && (!compact || listenOption==="word" ||
    canPauseAudio || activeFocusTrack?.key===String(selected) || Boolean(wordInterruption.current))}
   readingFeedback={activeVoice ? voiceFeedback : null}
   readingMarks={checkingSpelling ? spellingMarks[verseKey] : ownVoice && recitation.whole ? recitation.marks?.[verseKey] : null}
   ayahDisabled={ownVoice && voiceBusy && !ayahPlaying}
   playLabel={showAyahControl ? t("ayahAction",{action:t(ownVoice ? (ayahPlaying ? "readCheckFinish" : "readCheckStart")
    : ayahPending ? "cancel" : ayahPlaying ? "pause" : ayahActive ? "resume" : "play"),number:ayah.numberInSurah}) : null}
   actions={verseActions} bindHighlightedWord={bindHighlightedWord}/>;
 }
 function wordViewportProps(viewport) {
  return {
   scrollEventThrottle:16,
   onLayout:event=>{viewport.height=event.nativeEvent.layout.height;},
   onContentSizeChange:(_width,height)=>{viewport.contentHeight=height;},
   onScroll:event=>{
    viewport.offset=event.nativeEvent.contentOffset.y;
    if(viewport.destination!==null && Math.abs(viewport.destination-viewport.offset)<2) {
     viewport.destination=null;
    }
   },
   onTouchStart:()=>{
    if(!listeningMode) return;
    listenTouchHeld.current=true;
    const request=wordScroll.current;
    cancelAnimationFrame(request.frame);
    clearTimeout(request.retry);
    request.index=-1;
    viewport.destination=null;
   },
   onTouchEnd:event=>{listenTouchHeld.current=listeningMode && event.nativeEvent.touches.length>0;},
   onTouchCancel:()=>{listenTouchHeld.current=false;},
   onScrollBeginDrag:()=>{
    viewport.destination=null;
    clearTimeout(wordScroll.current.retry);
    wordScroll.current.index=-1;
   },
  };
 }
 function renderModeOptions(options,selectedOption,onSelect,disabled=false) {
  return <ScrollView horizontal persistentScrollbar style={styles.modeOptionsScroll} contentContainerStyle={styles.listenOptions}>
   {options.map(([option,label,icon])=>{
    const selected=selectedOption===option;
    return <Pressable key={option} accessibilityRole="button" disabled={disabled}
     accessibilityState={{selected,disabled}} onPress={()=>{if(!selected) onSelect(option);}}
     style={[styles.listenOption,{backgroundColor:selected ? GOLD : palette.soft}]}>
     <Icon name={icon} size={16} color={selected ? "#123f33" : palette.accent}/>
     <Text style={[styles.verseReference,{color:selected ? "#123f33" : palette.text}]} numberOfLines={1}>{t(label)}</Text>
    </Pressable>;
   })}
  </ScrollView>;
 }
 function renderSurahModeControls() {
  const chapterKey=String(selected);
  const chapterPending=focusPending===chapterKey;
  const chapterActive=focusTrack?.key===chapterKey && !focusStatus.error;
  const chapterOnReaderPlayer=!focusTrack && !focusPending && selectedAudioRequested && !audioError;
  const chapterPlaying=chapterOnReaderPlayer ? canPauseAudio : chapterActive && focusIsPlaying;
  const chapterLabel=chapterOnReaderPlayer ? playbackTitle : t(chapterPending ? "cancel" : chapterActive ? (chapterPlaying ? "pause" : "resume") : "playSurah");
  if(!checkingRecitation && !listeningMode) return null;
  return <>
   {checkingRecitation ? <View style={[styles.focusSpelling,{borderColor:palette.border}]}>
    {renderModeOptions([
     ["word","reciteSpelling","text-outline"],
     ["full","reciteFullSurah","mic-outline"],
     ["ayah","reciteByAyah","list-outline"],
    ],reciteOption,option=>{
     recitation.cancel();
     setVoiceVerse(null);
     setSpellingTarget(null);
     setReciteOption(option);
    },voiceBusy)}
    {recitation.phase==="listening" ? <RecitationListening label={t("recitationListening")} palette={palette}/> :
     <Text accessibilityLiveRegion="polite" style={[styles.verseReference,{color:palette.text}]}>
      {t(!recitation.available ? "readCheckBuild" : recitation.phase==="starting" ? "readCheckStarting"
       : recitation.phase==="processing" ? "readCheckProcessing" : recitation.message || (checkingSpelling ? "reciteSpellingHint" : reciteOption==="full" ? "reciteFullHint" : "reciteAyahHint"))}
     </Text>}
    {voiceBusy && recitation.message && recitation.message!=="readCheckMatched" ?
     <Text style={[styles.verseReference,{color:palette.text}]}>{t(recitation.message)}</Text> : null}
    {recitation.phase==="listening" || (recitation.whole && recitation.phase==="starting") ?
     <Button title={t("readCheckFinish")} icon="stop" secondary onPress={recitation.stop}/> : null}
    {reciteOption==="ayah" && !voiceBusy && verses.length>0 ? <Button title={t("readCheckStart")} icon="mic-outline" secondary
     onPress={()=>checkAyah(voiceVerse || `${selected}:${verses[0].numberInSurah}`)}/> : null}
    {reciteOption==="full" && !voiceBusy && verses.length>0 ? <Button title={t("readCheckStart")} icon="mic-outline" secondary onPress={checkFullSurah}/> : null}
    {reciteOption==="ayah" && recitation.available && !voiceBusy && voiceVerse && voiceVerse!==`${selected}:${verses.at(-1)?.numberInSurah}` ?
     <Button title={t("nextRecitationAyah")} icon="arrow-down" secondary onPress={nextVoiceAyah}/> : null}
   </View> : <>
   <View style={[styles.focusSpelling,{borderColor:palette.border}]}>
    {listenOption==="full" ? <>
     <Pressable accessibilityRole="button" onPress={chapterOnReaderPlayer ? toggleSurahPlayback : ()=>toggleFocusPlayback()}
      style={({pressed})=>[styles.focusPlay,styles.listenPrimary,{backgroundColor:palette.primary,opacity:pressed ? 0.82 : 1}]}>
      {chapterPending || chapterOnReaderPlayer && isAudioBuffering ? <ActivityIndicator color="#fff"/> :
       <Icon name={chapterPlaying ? "pause" : "play"} size={17} color="#fff"/>}
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.verseReference,{color:"#fff",flexShrink:1,fontWeight:"700"}]}>{chapterLabel}</Text>
     </Pressable>
     {chapterOnReaderPlayer && isAudioBuffering ? <Text accessibilityLiveRegion="polite" style={[styles.verseReference,{color:palette.muted}]}>{audioMessage}</Text> : null}
    </> : null}
    {renderModeOptions([
     ["full","listenFullSurah","play-circle-outline"],
     ["ayah","listenByAyah","list-outline"],
     ["word","listenSpelling","text-outline"],
    ],listenOption,chooseListenOption)}
    {listenOption==="ayah" ? <Text style={[styles.verseReference,{color:palette.muted}]}>{t("listenByAyahHint")}</Text> : null}
    {listenOption==="word" ? <>
     <Pressable accessibilityRole="switch" accessibilityState={{checked:spellWords}}
      onPress={()=>{
       cancelSpelling();
       wordPlayer.pause();
       setActiveWord(null);
       setSpellWords(value=>!value);
      }} style={[styles.focusPlay,{backgroundColor:palette.soft}]}>
      <Icon name={spellWords ? "checkmark-circle" : "volume-medium-outline"} size={17} color={palette.accent}/>
      <Text style={[styles.verseReference,{color:palette.text}]}>{t(spellWords ? "spellMode" : "wordMode")}</Text>
     </Pressable>
     {activeWord?.spelling ? <Text accessibilityLiveRegion="polite" style={[styles.verseReference,{color:palette.text}]}>
      {activeWord.spelling}{activeWord.speechUnavailable ? `\n${t("noVoice")}` : ""}
     </Text> : null}
    </> : null}
   </View>
   {focusError || focusStatus.error && focusTrack ? <Text accessibilityLiveRegion="polite" style={[styles.focusNotice,{color:palette.text}]}>{t("audioError")}</Text> : null}
   {activeWord && (activeWord.audioFailed || !activeWord.word.audio_url || wordAudioStatus.error) ? <Text accessibilityLiveRegion="polite" style={[styles.focusNotice,{color:palette.text}]}>{t("noWordAudio")}</Text> : null}
   </>}
  </>;
 }
 function renderArabicFocus() {
  const surah=surahs.find(item=>item[0]===selected);
  const continuousReading=!readerMode && !chapterIsPlaying && !activeFocusTrack && !wordInterruption.current;
  return <View style={[styles.flex,{backgroundColor:palette.card}]}>
   <View style={[styles.focusToolbar,{backgroundColor:palette.card,borderColor:palette.border}]}>
    <Pressable accessibilityRole="button" accessibilityLabel={t("closeFocus")} onPress={()=>setArabicFocus(false)} style={styles.focusIcon}>
     <Icon name="contract-outline" color={palette.accent}/>
    </Pressable>
    <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.focusTitle,{color:palette.text}]}>{surah?.[2] || `سورة ${selected}`}</Text>
    <View style={styles.focusZoom}>
     {[-1,0,1].map(step=>{
      if(step===0) return <Pressable key={step} accessibilityRole="button"
       accessibilityLabel={t("arabicTextSize")} accessibilityValue={{text:String(focusFontSize)}}
       onPress={()=>setFocusFontPickerOpen(true)}
       style={[styles.focusIcon,styles.focusZoomButton,{backgroundColor:palette.soft}]}>
       <Text style={[styles.verseReference,{color:palette.text,fontWeight:"700"}]}>{focusFontSize}</Text>
      </Pressable>;
      const disabled=step<0 ? focusFontSize<=FOCUS_FONT_MIN : focusFontSize>=FOCUS_FONT_MAX;
      return <Pressable key={step} accessibilityRole="button"
       accessibilityLabel={t(step<0 ? "decreaseArabicSize" : "increaseArabicSize")}
       accessibilityState={{disabled}} disabled={disabled}
       onPress={()=>setFocusFontOverride(value=>Math.max(FOCUS_FONT_MIN,Math.min(FOCUS_FONT_MAX,(value ?? fontSize)+step)))}
       style={({pressed})=>[styles.focusIcon,styles.focusZoomButton,
        {backgroundColor:palette.soft,opacity:disabled ? 0.45 : pressed ? 0.7 : 1}]}>
       <Icon name={step<0 ? "remove" : "add"} size={20} color={palette.accent}/>
      </Pressable>;
     })}
    </View>
   </View>
   <View style={styles.focusModeBar}>{renderSurahModes()}</View>
   {renderSurahModeControls()}
   <MushafFrame title={surah?.[2] || `سورة ${selected}`}>
    <FlatList ref={focusScroll} key={`${selected}:${continuousReading}`}
     data={continuousReading ? (verses.length ? [verses] : []) : verses}
     keyExtractor={item=>continuousReading ? "arabic-text" : String(item.number)}
     {...verseListOptions} {...wordViewportProps(focusViewport.current)} onScrollToIndexFailed={recoverWordScroll}
     style={styles.flex} contentContainerStyle={styles.mushafScrollContent}
     ListHeaderComponent={<>
      {loading ? <ActivityIndicator color={palette.accent}/> : null}
      {error ? <Button title={t("retry")} onPress={()=>setReaderRetry(value=>value+1)}/> : null}
      {listeningMode && wordLoadError ? <Button title={t("retryWords")} secondary onPress={()=>setWordReload(value=>value+1)}/> : null}
      {verses.length>0 && hasOpeningBasmala(selected) ? <MushafBasmala fontSize={focusFontSize}/> : null}
     </>}
     renderItem={({item})=>continuousReading
      ? <MushafText verses={item} fontSize={focusFontSize}/>
      : renderReaderVerse(item,true)}/>
   </MushafFrame>
   <Modal visible={focusFontPickerOpen} transparent animationType="fade" onRequestClose={()=>setFocusFontPickerOpen(false)}>
    <View style={styles.focusSizeOverlay}>
     <Pressable style={StyleSheet.absoluteFill} onPress={()=>setFocusFontPickerOpen(false)} accessible={false}/>
     <View accessibilityViewIsModal style={[styles.focusSizePanel,{backgroundColor:palette.card}]}>
      <View style={styles.focusSizeHeader}>
       <Text accessibilityRole="header" style={[styles.cardTitle,{color:palette.text}]}>{t("arabicTextSize")}</Text>
       <Pressable accessibilityRole="button" accessibilityLabel={t("closeFontPicker")} style={styles.focusIcon}
        onPress={()=>setFocusFontPickerOpen(false)}>
        <Icon name="close" color={palette.accent}/>
       </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.focusSizeGrid}>
       {FOCUS_FONT_SIZES.map(size=>{
        const selectedSize=size===focusFontSize;
        return <Pressable key={size} accessibilityRole="button" accessibilityState={{selected:selectedSize}}
         onPress={()=>{setFocusFontOverride(size);setFocusFontPickerOpen(false);}}
         style={[styles.focusIcon,styles.focusZoomButton,{backgroundColor:selectedSize ? GOLD : palette.soft}]}>
         <Text style={[styles.verseReference,{color:selectedSize ? "#123f33" : palette.text}]}>{size}</Text>
        </Pressable>;
       })}
      </ScrollView>
     </View>
    </View>
   </Modal>
  </View>;
 }
 function renderSaved() {
  return <ScrollView contentContainerStyle={styles.content}><Text style={[styles.heading,textStyle]}>{t("bookmarks")}</Text>
   {!saved.length?<Text style={[styles.body,{color:palette.muted}]}>{t("noBookmarks")}</Text>:saved.map(key=>{
    const [sn,an]=key.split(":").map(Number), s=surahs.find(x=>x[0]===sn);
    return <TouchableOpacity key={key} style={[styles.listRow,cardStyle]} onPress={()=>openSurah(sn)}><View style={[styles.number,{backgroundColor:palette.soft}]}><Text style={[styles.numberText,{color:palette.accent}]}>{an}</Text></View><View style={{flex:1}}><Text style={[styles.cardTitle,textStyle]}>{surahName(s,sn)}</Text><Text style={[styles.small,{color:palette.muted}]}>{t("verseNumber",{number:an})}</Text></View><TouchableOpacity onPress={()=>toggleBookmark(sn,an)}><Icon name="trash-outline" color={palette.muted}/></TouchableOpacity></TouchableOpacity>;
   })}</ScrollView>;
 }
 function renderSettings() {
   return <ScrollView contentContainerStyle={styles.content}><Text style={[styles.heading,textStyle]}>{t("settings")}</Text>
   <Section title={t("interfaceLanguage")}><View style={styles.pills}>{languages.map(l=><ChoicePill key={l} label={t(l)} selected={language===l} onPress={()=>chooseLanguage(l)}/>)}</View></Section>
   <Section title={t("appearance")}><View style={[styles.settingRow,cardStyle]}><Text style={[styles.cardTitle,textStyle]}>{t("darkMode")}</Text><Switch value={dark} onValueChange={setDark} trackColor={{false:palette.border,true:isDark ? palette.accent : GREEN}}/></View></Section>
   <Section title={t("reciter")}>
    <View style={[styles.reciterGrid,cardStyle]}>
     {[RECITER_IDS.slice(0,2),RECITER_IDS.slice(2)].map(ids=><View key={ids[0]} style={styles.reciterGridRow}>
      {ids.map(id=>{
       const selectedReciter=reciterId===id;
       const color=selectedReciter ? "#123f33" : palette.text;
       return <Pressable key={id} accessibilityRole="radio" accessibilityState={{checked:selectedReciter}}
        accessibilityLabel={t(RECITERS[id].label)} onPress={()=>chooseReciter(id)}
        style={({pressed})=>[styles.reciterTile,{backgroundColor:selectedReciter ? GOLD : palette.soft,
         borderColor:selectedReciter ? GOLD : palette.border,opacity:pressed ? 0.8 : 1}]}>
        <Icon name="person-circle-outline" size={30} color={color}/>
        <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}
         style={[styles.reciterTileLabel,{color}]}>{t(RECITERS[id].label)}</Text>
       </Pressable>;
      })}
     </View>)}
    </View>
   </Section>
   <Section title={t("arabicSize",{size:fontSize})}>
    <FontSizeSlider value={fontSize} palette={palette} label={t("arabicTextSize")} onChange={size=>{
     setFontSize(size);
     setFocusFontOverride(null);
    }}/>
   </Section>
   <Section title={t("about")}><Text style={[styles.body,{color:palette.muted}]}>{t("aboutApp")}</Text></Section>
  </ScrollView>;
 }
 function renderLife() {
  const item=LIFE[lifeTopic], topic=localizedLifeTopic(locale,lifeTopic,item);
  return <ScrollView contentContainerStyle={styles.content}>

   <View style={[styles.lifeHeader,{backgroundColor:palette.hero}]}><Text style={styles.heroTitle}>{t("life")}</Text><Text style={styles.heroSub}>{t("lifeIntro")}</Text></View>
   <Text style={[styles.sectionTitle,textStyle]}>{t("feelings")}</Text>
   <View style={styles.lifeGrid}>{LIFE.map((x,i)=><TouchableOpacity key={x.ref} onPress={()=>setLifeTopic(i)} style={[styles.lifeTile,cardStyle,lifeTopic===i&&{borderWidth:2,borderColor:palette.accent,backgroundColor:palette.soft}]}><Icon name={x.icon} size={25} color={palette.accent}/><Text style={[styles.tileText,textStyle]}>{localizedLifeTopic(locale,i,x).title}</Text></TouchableOpacity>)}</View>
   <View style={[styles.lifeResult,cardStyle]}><Text style={styles.eyebrow}>{t("relatedVerse",{verse:item.ref})}</Text><Text style={[styles.lifeQuote,textStyle]}>{topic.text}</Text><Text style={[styles.small,{color:palette.muted}]}>{t("paraphrase")}</Text><Button title={t("fullAyah")} onPress={()=>openSurah(Number(item.url.split("/")[0]))}/></View>
  </ScrollView>;
 }
 function renderAudio() {
  const surah=surahs.find(item=>item[0]===selected) || surahs[0];
  return <FlatList data={surahs} keyExtractor={item=>String(item[0])} contentContainerStyle={styles.content}
   ListHeaderComponent={<>
    <Text accessibilityRole="header" style={[styles.heading,textStyle]}>{t("recitations")}</Text>
    <View style={[styles.recitationPlayer,{backgroundColor:palette.hero}]}>
     <Icon name="headset-outline" color={GOLD} size={24}/>
     <Text numberOfLines={1} style={styles.heroTitle}>{surahName(surah,selected)}</Text>
     {locale!=="ar" ? <Text numberOfLines={1} style={styles.recitationArabic}>{surah[2]}</Text> : null}
     <Text numberOfLines={1} style={styles.recitationReciter}>{reciterName}</Text>
     <Pressable accessibilityRole="button" accessibilityLabel={playbackTitle}
      onPress={toggleSurahPlayback} style={({pressed})=>[styles.recitationPlay,{opacity:pressed ? 0.82 : 1}]}>
      {isAudioBuffering ? <ActivityIndicator color="#123f33"/> : <Icon name={playbackIcon} size={25} color="#123f33"/>}
     </Pressable>
    </View>
    {selectedAudioRequested && audioError ? <Text accessibilityLiveRegion="polite"
     style={[styles.body,{color:palette.text}]}>{t("audioError")}</Text> : null}
    <Text accessibilityRole="header" style={[styles.sectionTitle,textStyle]}>{t("chooseSurah")}</Text>
   </>}
   renderItem={({item})=><SurahRow item={item} showArabic={locale!=="ar"} name={surahName(item)}
    verseCount={t("ayahCount",{number:item[3]})} palette={palette} selected={selected===item[0]}
    onPress={()=>{setSelected(item[0]);playSurah(item[0]);}}/>}/>
 }
 function renderSupport() {
  return <ScrollView contentContainerStyle={styles.content}><View style={styles.supportIntro}><Text style={{fontSize:38,color:palette.accent}}>♡</Text><Text style={[styles.heading,textStyle]}>{t("support")}</Text><Text style={[styles.body,{color:palette.muted,textAlign:"center"}]}>{t("supportOptional")}</Text></View>
   <Section title={t("currency")}><View style={styles.pills}>{["BDT","USD"].map(c=><ChoicePill key={c} label={t(c)} selected={donationCurrency===c} onPress={()=>{setDonationCurrency(c);setDonationAmount(c==="BDT"?"100":"5");}}/>)}</View></Section>
   <Section title={t("chooseAmount")}><View style={styles.amountGrid}>{(donationCurrency==="BDT"?["50","100","250","500","1000"]:["1","5","10","20","50"]).map(a=><TouchableOpacity key={a} onPress={()=>setDonationAmount(a)} style={[styles.amount,{borderColor:donationAmount===a ? palette.accent : palette.border},donationAmount===a&&{backgroundColor:palette.primary}]}><Text style={[styles.cardTitle,donationAmount===a&&{color:"#fff"}]}>{donationCurrency==="BDT"?"৳":"$"}{a}</Text></TouchableOpacity>)}</View></Section>
   <Section title={t("paymentMethod")}><View style={styles.pills}>{(donationCurrency==="BDT"?["bKash","Nagad","Card","Bank"]:["Card","Bank"]).map(m=><ChoicePill key={m} label={t(m)} selected={donationMethod===m} onPress={()=>setDonationMethod(m)}/>)}</View></Section>
   <View style={[styles.notice,{backgroundColor:palette.soft}]}><Text style={[styles.body,{color:palette.text}]}>{t("paymentNotice")}</Text></View>
   <Button title={t("preview")} onPress={()=>showMessage("previewTitle","previewDetail",{currency:t(donationCurrency),amount:donationAmount,method:t(donationMethod)})}/>
  </ScrollView>;
 }

 verseActions.current={playWord,toggleBookmark,toggleFocusPlayback,checkAyah,stopReciting:recitation.stop};

 let body;
 if(page==="home") body=renderHome();
 else if(page==="quran") body=renderQuran();
 else if(page==="read") body=inArabicFocus ? renderArabicFocus() : renderRead();
 else if(page==="saved") body=renderSaved();
 else if(page==="settings") body=renderSettings();
 else if(page==="life") body=renderLife();
 else if(page==="audio") body=renderAudio();
 else if(page==="qaida") body=<QaidaScreen lessonIndex={route.value} palette={palette} language={language}
  onLesson={index=>go("qaida",index)} onNext={index=>go("qaida",index,true)}
  onPauseRecitation={()=>{
   if(requestedSurah!==null) {
    audioPlayer.pause();
    setPlaybackCommand({status:audioStatus,playing:false});
   }
  }}/>;
 else if(SHOW_SUPPORT && page==="support") body=renderSupport();

 if(!languageReady) return <SafeAreaView edges={["top","right","bottom","left"]} style={rootStyle}><ActivityIndicator color={palette.accent}/></SafeAreaView>;
 return <ThemeContext.Provider value={palette}><SafeAreaView edges={["top","right","bottom","left"]} style={rootStyle}><StatusBar barStyle={dark?"light-content":"dark-content"} backgroundColor={palette.card}/>
  {!inArabicFocus ? <View style={[styles.header,{backgroundColor:palette.card,borderColor:palette.border}]}>
   <View style={styles.headerIdentity}>
    {routes.length>1 && page!=="read" ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("back")} onPress={goBack} style={styles.headerBack}>
     <Icon name={rtl ? "arrow-forward" : "arrow-back"} color={palette.text}/>
    </TouchableOpacity> : null}
    <View style={[styles.headerMark,{backgroundColor:palette.soft}]}><Icon name="book-outline" color={palette.accent} size={19}/></View>
    <View style={styles.flex}><Text numberOfLines={1} style={[styles.brand,textStyle]}>{t("brand")}</Text></View>
   </View>
   <TouchableOpacity onPress={()=>go("settings")} style={[styles.langButton,{backgroundColor:palette.soft}]}><Icon name="language-outline" color={palette.text}/><Text numberOfLines={1} style={[styles.langText,textStyle]}>{t("language")}</Text></TouchableOpacity>
  </View> : null}
  <View style={styles.flex}>{body}</View>
  {!inArabicFocus && ["home","quran","read","saved","settings"].includes(page) ? <View style={[styles.tabBar,{backgroundColor:isDark ? palette.bg : palette.card,borderColor:palette.border}]}>
   {nav.map(([tab,icon,label])=>{
    const active=tab===(page==="read" ? "quran" : page);
    const color=active ? palette.accent : palette.muted;
    return <TouchableOpacity key={tab} accessibilityRole="tab" accessibilityState={{selected:active}} onPress={()=>go(tab)} style={styles.tab}>
     <View style={[styles.tabIndicator,active&&{backgroundColor:palette.soft}]}><Icon name={icon} color={color} size={21}/></View>
     <Text style={[styles.tabText,{color}]}>{label}</Text>
    </TouchableOpacity>;
   })}
  </View> : null}
  {renderExitPrompt()}
 </SafeAreaView></ThemeContext.Provider>;
}

function FontSizeSlider({value,onChange,palette,label}) {
 const width=useRef(0);
 const progress=(value-SETTINGS_FONT_MIN)/(SETTINGS_FONT_MAX-SETTINGS_FONT_MIN);
 function setSize(size) {
  onChange(Math.max(SETTINGS_FONT_MIN,Math.min(SETTINGS_FONT_MAX,size)));
 }
 function drag(event) {
  if(width.current<=0) return;
  const ratio=event.nativeEvent.locationX/width.current;
  setSize(Math.round(SETTINGS_FONT_MIN+ratio*(SETTINGS_FONT_MAX-SETTINGS_FONT_MIN)));
 }
 return <View style={styles.sizeSlider}>
  <View style={styles.sizeSliderTouch} accessible accessibilityRole="adjustable" accessibilityLabel={label}
   accessibilityValue={{min:SETTINGS_FONT_MIN,max:SETTINGS_FONT_MAX,now:value}}
   accessibilityActions={[{name:"increment"},{name:"decrement"}]}
   onAccessibilityAction={event=>setSize(value+(event.nativeEvent.actionName==="increment" ? 1 : -1))}
   onLayout={event=>{width.current=event.nativeEvent.layout.width;}}
   onStartShouldSetResponder={()=>true} onResponderTerminationRequest={()=>false}
   onResponderGrant={drag} onResponderMove={drag}>
   <View pointerEvents="none" style={[styles.sizeSliderTrack,{backgroundColor:palette.border}]}>
    <View style={[styles.sizeSliderFill,{width:`${progress*100}%`,backgroundColor:palette.accent}]}/>
    <View style={[styles.sizeSliderThumb,{left:`${progress*100}%`,backgroundColor:GOLD,borderColor:palette.accent}]}/>
   </View>
  </View>
  <View style={styles.sizeSliderBounds}>
   <Text style={[styles.small,{color:palette.muted}]}>{SETTINGS_FONT_MIN}</Text>
   <Text style={[styles.small,{color:palette.muted}]}>{SETTINGS_FONT_MAX}</Text>
  </View>
 </View>;
}

function MushafFrame({title,children}) {
 return <View style={styles.mushafPage}>
  <Text accessibilityLanguage="ar" style={styles.mushafTitle}>{title}</Text>
  <View style={[styles.mushafFrame,styles.flex]}>
   <View style={[styles.mushafInnerFrame,styles.flex]}>{children}</View>
   {[
    {top:-5,left:-5},{top:-5,right:-5},{bottom:-5,left:-5},{bottom:-5,right:-5},
   ].map((position,index)=><Text key={index} accessible={false} pointerEvents="none"
    style={[styles.mushafCorner,position]}>❦</Text>)}
  </View>
 </View>;
}

function MushafBasmala({fontSize}) {
 return <View style={styles.mushafBasmalaFrame}>
  <View style={styles.mushafBasmalaInner}>
   <Text accessibilityLanguage="ar" adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1}
    style={[styles.mushafBasmalaText,{color:MUSHAF_PALETTE.text,fontSize:Math.min(32,fontSize)}]}>{BASMALA}</Text>
  </View>
 </View>;
}

const MushafText=memo(function MushafText({verses,fontSize}) {
 const [rules,setRules]=useState([]);
 const measureLines=useCallback(({nativeEvent:{lines}})=>{
  const next=lines.slice(0,-1).map(line=>Math.round(line.y+line.height));
  setRules(previous=>previous.length===next.length && previous.every((value,index)=>value===next[index]) ? previous : next);
 },[]);

 return <View>
  <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
   {rules.map((top,index)=><View key={index} style={[styles.mushafRule,{top}]}/>)}
  </View>
  <Text accessibilityLanguage="ar" onTextLayout={measureLines} style={[styles.arabic,styles.continuousArabic,{
   color:MUSHAF_PALETTE.text,fontSize,lineHeight:Math.round(fontSize*1.8),
  }]}>
   {verses.map((ayah,index)=><React.Fragment key={ayah.number}>
    {index>0 ? " " : ""}{ayah.text.replace(AYAH_END_SUFFIX,"")}{AYAH_END_JOIN}
    <AyahEnd number={ayah.numberInSurah} color={MUSHAF_PALETTE.text}/>{RTL_MARK}
   </React.Fragment>)}
  </Text>
 </View>;
});

const ReaderWord=memo(function ReaderWord({word,verseKey,palette,fontSize,compact,picked,playing,
 readingMark,following,wordPlayable,actions,bindHighlightedWord}) {
 const marked=readingMark==="match" || readingMark==="review";
 const highlighted=picked || playing || marked;
 const dark=palette.isDark;
 const background=readingMark==="review" ? (dark ? "#52242a" : "#ffe1e3") :
  readingMark==="match" ? (dark ? "#144632" : "#d9f3e3") : playing ? GOLD : palette.soft;
 const color=readingMark==="review" ? (dark ? "#ffd7dc" : "#8c1320") :
  readingMark==="match" ? (dark ? "#c6ffe4" : "#164d32") : playing ? "#123f33" : highlighted ? palette.accent : palette.text;
 return <Pressable ref={playing || following ? bindHighlightedWord : undefined} collapsable={false}
  disabled={!wordPlayable} accessibilityRole={wordPlayable ? "button" : "text"} accessibilityState={{selected:highlighted}}
  onPress={()=>actions.current.playWord(verseKey,word)}
  style={({pressed})=>[styles.verseWord,(highlighted||pressed)&&{backgroundColor:background}]}>
  <Text style={{color,
   fontSize,lineHeight:Math.round(fontSize*(compact ? 1.55 : 1.65))}}>{word.text_uthmani}</Text>
 </Pressable>;
});

const ReaderVerse=memo(function ReaderVerse({ayah,verseKey,words,palette,fontSize,compact,pickedPosition,playingPosition,
 meaning,wordError,bookmarked,ayahPending,ayahPlaying,playLabel,actions,bindHighlightedWord,
 ownVoice,voicePosition,readingFeedback,readingMarks,ayahDisabled,showAyahControl,wordPlayable,spellingPrompt}) {
 const marker=<AyahEnd number={ayah.numberInSurah} color={palette.text}/>;
 const text=words?.length ? <View style={[styles.verseWords,compact&&styles.focusWords]}>
  {words.map((word,index)=>{
   const item=<ReaderWord key={word.id} word={word} verseKey={verseKey} palette={palette} fontSize={fontSize}
    compact={compact} picked={pickedPosition===word.position} playing={playingPosition===word.position}
    wordPlayable={wordPlayable} following={voicePosition===word.position}
    readingMark={readingMarks?.[word.position] ?? (readingFeedback?.matched[index] ? "match" : readingFeedback?.final ? "review" : null)}
    actions={actions} bindHighlightedWord={bindHighlightedWord}/>;
   return index===words.length-1
    ? <View key={word.id} style={styles.ayahEndWord}>{item}{marker}</View>
    : item;
  })}
 </View> : <Text accessibilityLanguage="ar" style={[styles.arabic,{color:palette.text,fontSize,
  lineHeight:Math.round(fontSize*(compact ? 1.55 : 1.65)),marginVertical:compact ? 0 : 4}]}>
  {ayah.text.replace(AYAH_END_SUFFIX,"")}
  {AYAH_END_JOIN}{marker}{RTL_MARK}
 </Text>;

 const spellingGuide=spellingPrompt ? <Text accessibilityLiveRegion="polite"
  style={[styles.small,{color:palette.text}]}>{spellingPrompt}</Text> : null;
 const ayahControl=showAyahControl ? <Pressable accessibilityRole="button" accessibilityLabel={playLabel} disabled={ayahDisabled}
   onPress={()=>ownVoice ? (ayahPlaying ? actions.current.stopReciting() : actions.current.checkAyah(verseKey)) :
    actions.current.toggleFocusPlayback(verseKey)} style={[styles.focusIcon,ayahDisabled&&{opacity:0.45}]}>
   {ayahPending ? <ActivityIndicator color={palette.accent}/> : <Icon name={ownVoice ? (ayahPlaying ? "stop-circle-outline" : "mic-outline")
    : ayahPlaying ? "pause-circle-outline" : "play-circle-outline"} color={palette.accent} size={24}/>}
  </Pressable> : null;

 if(compact) return <View style={[styles.focusVerse,{borderColor:palette.border},playingPosition!==null&&{backgroundColor:palette.card}]}>
  <View style={styles.focusVerseText}>{text}{spellingGuide}</View>
  {ayahControl}
 </View>;

 return <View style={[styles.verse,{backgroundColor:palette.card,borderColor:palette.border}]}>
  <View style={styles.verseTop}>
   <Text style={[styles.verseNumber,{color:palette.muted}]}>{verseKey}</Text>
   <View style={styles.verseActions}>
   {ayahControl}
   <TouchableOpacity accessibilityRole="button" style={styles.focusIcon} onPress={()=>actions.current.toggleBookmark(Number(verseKey.split(":")[0]),ayah.numberInSurah)}>
    <Icon name={bookmarked ? "heart" : "heart-outline"} color={palette.accent} size={20}/>
   </TouchableOpacity>
   </View>
  </View>
  {text}
  {spellingGuide}
  {meaning!==null ? <View style={[styles.wordMeaning,{backgroundColor:palette.soft}]} accessibilityLiveRegion="polite">
   <Text style={[styles.verseReference,{color:palette.text}]}>{meaning}</Text>
   {wordError ? <Text style={[styles.small,{color:palette.text}]}>{wordError}</Text> : null}
  </View> : ayah.translation ? <Text style={[styles.verseTranslation,{color:palette.text}]}>{ayah.translation}</Text> : null}
 </View>;
});

function SurahRow({item,onPress,palette,selected,name,verseCount,showArabic}) {
 return <TouchableOpacity onPress={onPress} style={[styles.listRow,{backgroundColor:palette.card,borderColor:palette.border},selected&&{borderColor:palette.accent}]}>
  <View style={[styles.number,{backgroundColor:palette.soft}]}><Text style={[styles.numberText,{color:palette.accent}]}>{item[0]}</Text></View>
  <View style={{flex:1}}><Text style={[styles.cardTitle,{color:palette.text}]}>{name}</Text><Text style={[styles.small,{color:palette.muted}]}>{verseCount}</Text></View>
  {showArabic ? <Text style={[styles.arabicName,{color:palette.accent}]}>{item[2]}</Text> : null}
 </TouchableOpacity>;
}
const lightColors={
 bg:"#f6f8f5",card:"#fff",text:"#162620",muted:"#52645b",accent:"#155f48",
 header:"#123f33",headerControl:"#ffffff20",border:"#dce5de",soft:"#e2efe6",
 primary:GREEN,hero:GREEN,
 overlay:"rgba(5, 21, 16, 0.66)",
};
const darkColors={
 isDark:true,bg:"#101713",card:"#19231d",text:"#eef4ef",muted:"#b8c8be",accent:GOLD,
 header:"#111914",headerControl:"#ffffff20",border:"#35453b",soft:"#26372d",
 primary:"#283c31",hero:"#1a352a",
 overlay:"rgba(0, 0, 0, 0.78)",
};
const ThemeContext=React.createContext(lightColors);
const styles=StyleSheet.create({
 root:{flex:1},flex:{flex:1},content:{padding:20,paddingBottom:34},contentTop:{padding:20,paddingBottom:8},
 header:{minHeight:64,borderBottomWidth:StyleSheet.hairlineWidth,paddingHorizontal:16,paddingVertical:7,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
 headerIdentity:{flex:1,flexDirection:"row",alignItems:"center",gap:8},
 headerMark:{width:36,height:36,borderRadius:12,alignItems:"center",justifyContent:"center"},
 headerBack:{width:44,height:44,alignItems:"center",justifyContent:"center"},
 exitOverlay:{flex:1,justifyContent:"center",alignItems:"center",padding:24},
 exitCard:{width:"100%",maxWidth:360,borderRadius:26,borderWidth:1,padding:24,alignItems:"center",elevation:12,
  shadowColor:"#071910",shadowOpacity:0.24,shadowRadius:20,shadowOffset:{width:0,height:8}},
 exitIcon:{width:56,height:56,borderRadius:18,alignItems:"center",justifyContent:"center",marginBottom:14},
 exitTitle:{fontSize:23,fontWeight:"800",textAlign:"center"},
 exitDescription:{fontSize:15,lineHeight:22,textAlign:"center",marginTop:7},
 exitActions:{alignSelf:"stretch",flexDirection:"row",flexWrap:"wrap",gap:10,marginTop:22},
 exitButton:{flexGrow:1,flexBasis:108,minHeight:48,paddingHorizontal:14,paddingVertical:10,borderRadius:14,borderWidth:1,
  alignItems:"center",justifyContent:"center"},
 exitButtonText:{fontSize:15,fontWeight:"700",textAlign:"center"},
 exitStay:{backgroundColor:GOLD,borderColor:GOLD},
 exitStayText:{color:"#123f33"},
 exitPressed:{opacity:0.72},
 brand:{fontSize:20,fontWeight:"700",letterSpacing:-.3},
 langButton:{flexDirection:"row",alignItems:"center",gap:6,minHeight:44,maxWidth:"36%",paddingHorizontal:12,borderRadius:22},langText:{fontSize:12,fontWeight:"600",flexShrink:1},
 eyebrow:{fontSize:13,fontWeight:"600"},heading:{fontSize:31,lineHeight:39,fontWeight:"700",letterSpacing:-.6,marginTop:4,marginBottom:12},
 hero:{borderRadius:23,padding:23,minHeight:190,justifyContent:"center",marginBottom:17,overflow:"hidden"},
 heroDecoration:{position:"absolute",end:-12,top:-14,width:154,height:154,borderRadius:77,backgroundColor:"#ffffff0c",alignItems:"center",justifyContent:"center"},
 heroEyebrow:{color:GOLD,fontSize:10,fontWeight:"800",letterSpacing:1.7},heroTitle:{color:"#fff",fontSize:26,fontWeight:"800",marginTop:8},heroSub:{color:"#e2eee6",fontSize:13,marginTop:4,marginBottom:15},
 heroButton:{backgroundColor:GOLD,alignSelf:"flex-start",marginTop:8,minHeight:44,paddingHorizontal:17,flexDirection:"row",alignItems:"center",gap:8,borderRadius:22},heroButtonText:{color:"#173c32",fontWeight:"800"},
 homePlayer:{borderWidth:1,borderRadius:18,padding:12,gap:10,marginBottom:16},
 homePlayerInfo:{flexDirection:"row",alignItems:"center",gap:10},
 homePlayerActions:{flexDirection:"row",flexWrap:"wrap",gap:8},
 homePlayerButton:{flexGrow:1,flexShrink:1,minHeight:44,borderRadius:12,paddingHorizontal:10,paddingVertical:7,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6},
 reciterGrid:{width:"100%",maxWidth:340,aspectRatio:1,alignSelf:"center",borderWidth:1,borderRadius:16,padding:10,gap:10},
 reciterGridRow:{flex:1,flexDirection:"row",gap:10},
 reciterTile:{flex:1,minWidth:0,borderWidth:1,borderRadius:11,alignItems:"center",justifyContent:"center",gap:6,padding:6},
 reciterTileLabel:{fontWeight:"700",fontSize:13,textAlign:"center"},
 recitationPlayer:{alignItems:"center",borderRadius:20,padding:18,gap:4,marginVertical:12},
 recitationArabic:{color:GOLD,fontSize:22,textAlign:"center"},
 recitationReciter:{color:"#e2eee6",fontSize:14,textAlign:"center"},
 recitationPlay:{width:56,height:56,borderRadius:28,marginTop:8,backgroundColor:GOLD,
  alignItems:"center",justifyContent:"center"},
 homePlayerLabel:{fontSize:13,fontWeight:"700",flexShrink:1},
 lifeEntry: {
  borderWidth: 1,
  borderLeftWidth: 4,
  borderLeftColor: "#b89b59",
  borderRadius: 18,
  padding: 15,
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  marginBottom: 9
},
 iconBubble:{width:43,height:43,borderRadius:13,alignItems:"center",justifyContent:"center"},
 cardTitle:{fontSize:15,fontWeight:"700"},small:{fontSize:12,lineHeight:18},body:{fontSize:14,lineHeight:21},
 section:{marginTop:24},sectionTitle:{fontSize:19,lineHeight:25,fontWeight:"700",marginBottom:12},
 grid:{flexDirection:"row",flexWrap:"wrap",gap:10},tile:{width:"48%",minHeight:98,borderWidth:1,borderRadius:17,padding:13,justifyContent:"center",gap:9},
 tileText:{fontSize:13,fontWeight:"700"},card:{borderWidth:1,borderRadius:18,padding:16},
 supportCard:{borderWidth:1,borderRadius:20,padding:17,marginTop:23},button:{borderRadius:12,minHeight:45,paddingHorizontal:15,paddingVertical:11,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,marginTop:10},
 buttonText:{color:"#fff",fontWeight:"700"},buttonSecondary:{alignSelf:"flex-start"},
 listRow:{borderWidth:1,borderRadius:15,padding:13,marginBottom:9,flexDirection:"row",alignItems:"center",gap:12},
 number:{width:37,height:38,borderRadius:11,alignItems:"center",justifyContent:"center"},numberText:{fontWeight:"800"},
 searchField:{minHeight:52,marginTop:12,marginBottom:8,borderWidth:1,borderRadius:26,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:16},
 searchInput:{flex:1,minHeight:50,fontSize:16,paddingVertical:0},
 arabicName:{fontSize:21},verse:{borderWidth:1,borderRadius:12,paddingHorizontal:10,paddingVertical:5,marginTop:6},verseTop:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
 arabic:{fontSize:31,lineHeight:62,textAlign:"right",writingDirection:"rtl",direction:"rtl",marginVertical:14},
 ayahEndSlot:{width:30,height:30,alignItems:"center",justifyContent:"center"},
 ayahEndRing:{width:24,height:24,borderWidth:1,borderRadius:12,alignItems:"center",justifyContent:"center"},
 ayahEndInnerRing:{position:"absolute",width:20,height:20,borderWidth:StyleSheet.hairlineWidth,borderRadius:10},
 ayahEndFlourish:{position:"absolute",width:5,height:5,borderWidth:StyleSheet.hairlineWidth,borderRadius:2,transform:[{rotate:"45deg"}]},
 ayahEndNumber:{fontSize:11,lineHeight:14,includeFontPadding:false,textAlign:"center"},
 ayahEndWord:{direction:"ltr",flexDirection:"row-reverse",alignItems:"center",maxWidth:"100%"},
 verseWords:{direction:"ltr",flexDirection:"row-reverse",flexWrap:"wrap",gap:3,marginVertical:8},
 verseWord:{minHeight:44,maxWidth:"100%",paddingHorizontal:3,borderRadius:7,justifyContent:"center"},
 focusToolbar:{flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:16,paddingTop:14,paddingBottom:10,borderBottomWidth:1},
 sizeSlider:{direction:"ltr",paddingHorizontal:12},
 sizeSliderTouch:{height:44,justifyContent:"center"},
 sizeSliderTrack:{height:6,borderRadius:3},
 sizeSliderFill:{height:6,borderRadius:3},
 sizeSliderThumb:{position:"absolute",width:22,height:22,top:-8,marginLeft:-11,borderRadius:11,borderWidth:2},
 sizeSliderBounds:{flexDirection:"row",justifyContent:"space-between"},
 focusSizeOverlay:{flex:1,justifyContent:"center",alignItems:"center",backgroundColor:"#0008",padding:20},
 focusSizePanel:{width:"100%",maxWidth:420,maxHeight:"75%",borderRadius:18,padding:16},
 focusSizeHeader:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
 focusSizeGrid:{flexDirection:"row",flexWrap:"wrap",gap:8,paddingBottom:4},
 focusZoom:{flexDirection:"row",direction:"ltr",gap:4},
 focusZoomButton:{borderRadius:10},
 focusTitle:{flex:1,textAlign:"center",fontSize:23,fontWeight:"700"},
 focusIcon:{width:44,height:44,alignItems:"center",justifyContent:"center"},
 focusPlay:{minHeight:44,maxWidth:"100%",borderRadius:16,paddingHorizontal:14,paddingVertical:10,flexDirection:"row",alignItems:"center",gap:8},
 readerFocusButton:{marginTop:12,alignSelf:"center",justifyContent:"center",paddingHorizontal:12,paddingVertical:8},
 surahModes:{flexDirection:"row",gap:12,marginTop:16},
 surahMode:{flex:1,minWidth:0,height:48,borderRadius:13,borderWidth:1,paddingHorizontal:12,
  paddingVertical:6,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},
 surahModeLabel:{fontSize:14,lineHeight:16,fontWeight:"800",flexShrink:1,textAlign:"center",includeFontPadding:false},
 focusModeBar:{paddingHorizontal:16,paddingBottom:8},
 modeOptionsScroll:{alignSelf:"stretch",flexGrow:0},
 listenPrimary:{alignSelf:"stretch",justifyContent:"center"},
 listenOptions:{flexDirection:"row",gap:10,paddingBottom:6},
 listenOption:{flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:12,paddingVertical:10,minHeight:44,borderRadius:11},
 focusNotice:{paddingHorizontal:20,paddingVertical:8},
 focusSpelling:{alignItems:"flex-start",gap:10,paddingHorizontal:16,paddingVertical:12,borderBottomWidth:StyleSheet.hairlineWidth},
 mushafScrollContent:{paddingBottom:16},
 mushafPage:{flex:1,backgroundColor:MUSHAF_PALETTE.bg,paddingHorizontal:8,paddingBottom:8},
 mushafTitle:{color:"#171511",textAlign:"center",writingDirection:"rtl",fontSize:14,marginBottom:4},
 mushafFrame:{borderWidth:2,borderColor:"#171511",padding:3},
 mushafInnerFrame:{borderWidth:1,borderColor:"#171511",paddingHorizontal:5,paddingVertical:4},
 mushafBasmalaFrame:{marginHorizontal:8,marginTop:5,marginBottom:9,padding:2,borderWidth:1,borderColor:"#171511",borderRadius:15},
 mushafBasmalaInner:{borderWidth:StyleSheet.hairlineWidth,borderColor:"#171511",borderRadius:12,
  paddingHorizontal:8,paddingVertical:4,backgroundColor:"#f7f2e6"},
 mushafBasmalaText:{textAlign:"center",writingDirection:"rtl",fontWeight:"700"},
 mushafRule:{position:"absolute",left:0,right:0,height:StyleSheet.hairlineWidth,backgroundColor:"#9a968d"},
 mushafCorner:{position:"absolute",width:16,height:16,lineHeight:16,fontSize:13,textAlign:"center",
  includeFontPadding:false,backgroundColor:"#fffefa",color:"#171511"},
 continuousArabic:{marginVertical:0,textAlign:"justify",writingDirection:"rtl",direction:"rtl"},
 focusContent:{paddingHorizontal:16,paddingTop:12,paddingBottom:24},
 focusVerse:{flexDirection:"row-reverse",alignItems:"flex-start",borderBottomWidth:StyleSheet.hairlineWidth,paddingVertical:4},
 focusVerseText:{flex:1},
 focusWords:{columnGap:2,rowGap:0,marginVertical:0},
 wordMeaning:{paddingHorizontal:10,paddingVertical:7,borderRadius:9},
 verseTranslation:{fontSize:15,lineHeight:24},
 verseActions:{flexDirection:"row",alignItems:"center",gap:8},
 verseNumber:{fontSize:12,lineHeight:18},
 verseReference:{fontSize:14,lineHeight:20},
 readerHeader:{borderRadius:18,padding:12,marginBottom:8},
 readerBack:{alignSelf:"flex-start",width:44,height:44,borderRadius:14,alignItems:"center",justifyContent:"center"},
 readerTitle:{color:"#fff",fontSize:29,fontWeight:"800",textAlign:"center",marginTop:16},
 readerArabicTitle:{color:GOLD,fontSize:26,textAlign:"center",marginTop:2},
 openingBasmala:{fontSize:24,lineHeight:42,marginVertical:8,textAlign:"center",writingDirection:"rtl"},
 notice:{padding:15,borderRadius:13,marginVertical:12},
 tabBar:{borderTopWidth:1,flexDirection:"row",paddingHorizontal:8,paddingTop:8,paddingBottom:8,gap:5},tab:{flex:1,minHeight:54,alignItems:"center",justifyContent:"center",gap:4},tabIndicator:{width:56,height:30,borderRadius:15,alignItems:"center",justifyContent:"center"},tabText:{fontSize:11,fontWeight:"700"},
 pills:{flexDirection:"row",flexWrap:"wrap",gap:8},pill:{paddingHorizontal:14,paddingVertical:10,borderRadius:12,borderWidth:1},pillText:{fontWeight:"700"},
 settingRow:{borderWidth:1,borderRadius:14,padding:14,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
 lifeHeader:{borderRadius:20,padding:22,marginVertical:17},rowBetween:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginTop:8},
 lifeGrid:{flexDirection:"row",flexWrap:"wrap",gap:10,marginTop:10},lifeTile:{width:"48%",minHeight:105,borderWidth:1,borderRadius:17,alignItems:"center",justifyContent:"center",gap:8,padding:10},
 lifeResult:{borderWidth:1,borderTopWidth:3,borderTopColor:"#c3a56a",borderRadius:19,padding:18,marginTop:18},lifeQuote:{fontSize:20,lineHeight:32,marginVertical:14},
 supportIntro:{alignItems:"center",paddingVertical:18},amountGrid:{flexDirection:"row",flexWrap:"wrap",gap:9},amount:{width:"30%",borderWidth:1,borderRadius:12,padding:15,alignItems:"center"}
});
