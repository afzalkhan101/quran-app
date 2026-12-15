import * as Speech from "expo-speech";

let voiceLookup;
let voicesExpireAt=0;

export function getPracticeVoices() {
 if(voiceLookup && Date.now()<voicesExpireAt) return voiceLookup;
 voicesExpireAt=Date.now()+60000;
 voiceLookup=Speech.getAvailableVoicesAsync().catch(()=>{
  voicesExpireAt=0;
  return [];
 });
 return voiceLookup;
}

export async function speakPracticeText(text,voices,{rate,isCurrent}) {
 for(const voice of voices.slice(0,3)) {
  if(!isCurrent()) return false;
  const spoken=await new Promise(resolve=>{
   try {
    Speech.speak(text,{
     voice:voice.identifier,language:voice.language,rate,
     onDone:()=>resolve(true),onStopped:()=>resolve(false),onError:()=>resolve(false),
    });
   } catch {
    resolve(false);
   }
  });
  if(spoken) return isCurrent();
 }
 return false;
}

export function pauseBetweenParts() {
 return new Promise(resolve=>setTimeout(resolve,180));
}
