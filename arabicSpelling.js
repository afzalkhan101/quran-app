const letterNames = {
 ا:"আলিফ", ٱ:"হামজাতুল ওয়াসল", أ:"আলিফের ওপর হামজা", إ:"আলিফের নিচে হামজা",
 آ:"মাদ্দসহ আলিফ", ء:"হামজা", ؤ:"ওয়াওয়ের ওপর হামজা", ئ:"ইয়ার ওপর হামজা",
 ب:"বা", ت:"তা", ث:"ছা", ج:"জীম", ح:"গলার হা", خ:"খা", د:"দাল", ذ:"যাল",
 ر:"রা", ز:"যায়", س:"সীন", ش:"শীন", ص:"সোয়াদ", ض:"দোয়াদ", ط:"ত্বা",
 ظ:"যোয়া", ع:"আইন", غ:"গইন", ف:"ফা", ق:"ক্বাফ", ك:"কাফ", ل:"লাম",
 م:"মীম", ن:"নূন", ه:"হা", ة:"তা মারবুতা", و:"ওয়াও", ي:"ইয়া", ى:"আলিফ মাকসুরা",
};

const markNames = {
 "\u064B":"দুই যবর", "\u064C":"দুই পেশ", "\u064D":"দুই যের",
 "\u064E":"যবর", "\u064F":"পেশ", "\u0650":"যের",
 "\u0651":"তাশদীদ", "\u0652":"সুকুন", "\u0653":"মাদ্দ",
 "\u0654":"হামজা", "\u0655":"হামজা", "\u0656":"খাড়া যের", "\u0657":"উল্টো পেশ", "\u0670":"খাড়া যবর",
 "\u06DF":"ছোট গোল চিহ্ন", "\u06E0":"ছোট লম্বা গোল চিহ্ন",
 "\u06E1":"সুকুন", "\u06E2":"ছোট মীম", "\u06E3":"ছোট সীন",
 "\u06E4":"মাদ্দ", "\u06E5":"ছোট ওয়াও", "\u06E6":"ছোট ইয়া",
 "\u06E7":"ছোট ইয়া", "\u06E8":"ছোট নূন", "\u06ED":"ছোট মীম",
};

export function describeArabicSpelling(word, locale="bn") {
 const letters=locale==="bn" ? letterNames : localLetters[locale];
 const signs=locale==="bn" ? markNames : localMarks[locale];
 const groups=[];
 for(const character of word.normalize("NFC")) {
  const letter=letters[character];
  const mark=signs[character];
  if(letter) groups.push({letter,marks:[]});
  else if(mark && groups.length) {
   const marks=groups[groups.length-1].marks;
   if(!marks.includes(mark)) {
    if(character==="\u0651") marks.unshift(mark);
    else marks.push(mark);
   }
  }
 }
 const end=locale==="bn" || locale==="hi" ? "।" : locale==="ur" ? "۔" : ".";
 return groups.map(({letter,marks})=>{
  if(!marks.length) return letter;
  if(locale==="bn") {
   const base=letter.endsWith("া") ? `${letter} হরফে` : `${letter}ে`;
   return marks.length===1 ? `${base} ${marks[0]}` : `${base} ${marks[0]}, সঙ্গে ${marks.slice(1).join(" আর ")}`;
  }
  if(locale==="ar") return `${letter} مع ${marks.join(" و")}`;
  if(locale==="ur") return `${letter} پر ${marks.join(" اور ")}`;
  if(locale==="hi") return `${letter} पर ${marks.join(" और ")}`;
  return `${letter} with ${marks.join(" and ")}`;
 }).join(`${end} `)+(groups.length ? end : "");
}

function voiceGender(voice) {
 const labels=`${voice.gender || ""} ${voice.name || ""} ${voice.identifier || ""}`;
 return labels.match(/(?:^|[^a-z])(female|male)(?:$|[^a-z])/i)?.[1].toLowerCase();
}

export function rankSpellingVoices(voices,locale,{preferFemale=false,selectedVoice}={}) {
 const matching=voices.filter(voice=>voice.language?.toLowerCase().split(/[-_]/)[0]===locale &&
  (!preferFemale || voiceGender(voice)!=="male"));
 const preferred={bn:"bn-bd",en:"en-gb",ar:"ar-sa",ur:"ur-pk",hi:"hi-in"}[locale];
 function score(voice) {
  const premium=/(?:^|[.-])premium(?:$|[.-])/i.test(voice.identifier);
  const enhanced=voice.quality==="Enhanced" || /(?:^|[.-])enhanced(?:$|[.-])/i.test(voice.identifier);
  const regional=voice.language.toLowerCase().replace("_","-")===preferred;
  return (voice.identifier===selectedVoice ? 16 : 0)+(preferFemale && voiceGender(voice)==="female" ? 8 : 0)
   +(premium ? 4 : enhanced ? 2 : 0)+(regional ? 1 : 0);
 }
 return matching.sort((first,second)=>score(second)-score(first));
}

const letterTranslations = {
 en:"Alif|Alif with hamzat al-waṣl|Alif with hamzah above|Alif with hamzah below|Alif with maddah|Hamzah|Wāw with hamzah|Yā with hamzah|Bā|Tā|Thā|Jīm|Ḥā|Khā|Dāl|Dhāl|Rā|Zāy|Sīn|Shīn|Ṣād|Ḍād|Ṭā|Ẓā|ʿAyn|Ghayn|Fā|Qāf|Kāf|Lām|Mīm|Nūn|Hā|Tā marbūṭah|Wāw|Yā|Alif maqṣūrah",
 ar:"أَلِف|هَمْزَة الوَصْل|أَلِف بهمزة فوقها|أَلِف بهمزة تحتها|أَلِف ممدودة|هَمْزَة|واو عليها همزة|ياء عليها همزة|باء|تاء|ثاء|جيم|حاء|خاء|دال|ذال|راء|زاي|سين|شين|صاد|ضاد|طاء|ظاء|عين|غين|فاء|قاف|كاف|لام|ميم|نون|هاء|تاء مربوطة|واو|ياء|ألف مقصورة",
 ur:"الف|ہمزۂ وصل|اوپر ہمزے والا الف|نیچے ہمزے والا الف|مد والا الف|ہمزہ|ہمزے والی واؤ|ہمزے والی یاء|باء|تاء|ثاء|جیم|حاء|خاء|دال|ذال|راء|زاء|سین|شین|صاد|ضاد|طاء|ظاء|عین|غین|فاء|قاف|کاف|لام|میم|نون|ہاء|تائے مربوطہ|واؤ|یاء|الف مقصورہ",
 hi:"अलिफ़|हम्ज़तुल वस्ल|ऊपर हम्ज़े वाला अलिफ़|नीचे हम्ज़े वाला अलिफ़|मद्द वाला अलिफ़|हम्ज़ा|हम्ज़े वाला वाव|हम्ज़े वाली या|बा|ता|था|जीम|गले की हा|ख़ा|दाल|ज़ाल|रा|ज़ाय|सीन|शीन|साद|ज़ाद|त्वा|ज़्वा|ऐन|ग़ैन|फ़ा|क़ाफ़|काफ़|लाम|मीम|नून|हा|ताए मर्बूता|वाव|या|अलिफ़ मक़सूरा",
};

const markTranslations = {
 en:"Double fatḥah|Double ḍammah|Double kasrah|Fatḥah|Ḍammah|Kasrah|Shaddah|Sukūn|Maddah|Hamzah|Hamzah|Standing kasrah|Inverted ḍammah|Dagger alif|Small round mark|Small upright oval|Sukūn|Small mīm|Small sīn|Maddah|Small wāw|Small yā|Small yā|Small nūn|Small mīm",
 ar:"تنوين فتح|تنوين ضم|تنوين كسر|فتحة|ضمة|كسرة|شدة|سكون|مد|همزة|همزة|كسرة قائمة|ضمة مقلوبة|ألف خنجرية|دائرة صغيرة|دائرة بيضاوية صغيرة|سكون|ميم صغيرة|سين صغيرة|مد|واو صغيرة|ياء صغيرة|ياء صغيرة|نون صغيرة|ميم صغيرة",
 ur:"دو زبر|دو پیش|دو زیر|زبر|پیش|زیر|تشدید|سکون|مد|ہمزہ|ہمزہ|کھڑی زیر|الٹا پیش|کھڑی زبر|چھوٹا گول نشان|چھوٹا لمبا گول نشان|سکون|چھوٹی میم|چھوٹی سین|مد|چھوٹی واؤ|چھوٹی یاء|چھوٹی یاء|چھوٹا نون|چھوٹی میم",
 hi:"दो ज़बर|दो पेश|दो ज़ेर|ज़बर|पेश|ज़ेर|तश्दीद|सुकून|मद्द|हम्ज़ा|हम्ज़ा|खड़ा ज़ेर|उलटा पेश|खड़ा ज़बर|छोटा गोल चिह्न|छोटा अंडाकार चिह्न|सुकून|छोटी मीम|छोटी सीन|मद्द|छोटा वाव|छोटी या|छोटी या|छोटा नून|छोटी मीम",
};

function localizedNames(original, translations) {
 return Object.fromEntries(Object.entries(translations).map(([locale,names])=>{
  const terms=names.split("|");
  return [locale,Object.fromEntries(Object.keys(original).map((key,index)=>[key,terms[index]]))];
 }));
}
const localLetters=localizedNames(letterNames,letterTranslations);
const localMarks=localizedNames(markNames,markTranslations);
