function arabicWords(text) {
 return text.normalize("NFC")
  .replace(/[\p{Mark}ـ]/gu,"")
  .replace(/[أإآٱ]/gu,"ا")
  .replace(/[^\p{Letter}]+/gu," ")
  .match(/\p{Script=Arabic}+/gu) || [];
}

export function checkSpokenSpelling(expected,transcript,confidence,locale) {
 if(confidence>=0 && confidence<0.5) return null;
 function normalize(text) {
  const value=text.normalize("NFC").toLowerCase();
  return (locale==="ar" ? value.replace(/[\p{Mark}ـ]/gu,"").replace(/[أإآ]/gu,"ا") : value)
   .replace(/[^\p{Letter}\p{Mark}]+/gu," ").trim();
 }
 const heard=normalize(transcript);
 const target=normalize(expected);
 if(!heard || !target) return null;
 return {matched:[heard===target],extra:0};
}

export function checkReadingWords(expected,transcript,confidence,{partial=false}={}) {
 if(confidence>=0 && confidence<0.5) return null;
 const heard=arabicWords(transcript);
 const target=expected.map(word=>[
  arabicWords(word).join(""),arabicWords(word.replace(/ٰ/gu,"ا")).join(""),
 ]);
 if(!heard.length || !target.some(word=>word.some(form=>heard.includes(form))) || heard.length>target.length+4) return null;

 // Align insertions and omissions so one missed word does not shift all the feedback.
 const costs=Array.from({length:target.length+1},()=>Array(heard.length+1).fill(0));
 for(let i=0;i<=target.length;i++) costs[i][0]=i;
 for(let j=0;j<=heard.length;j++) costs[0][j]=j;
 for(let i=1;i<=target.length;i++) {
  for(let j=1;j<=heard.length;j++) {
   const same=target[i-1].includes(heard[j-1]);
   costs[i][j]=Math.min(costs[i-1][j]+1,costs[i][j-1]+1,costs[i-1][j-1]+(same ? 0 : 1));
  }
 }

 const matched=Array(target.length).fill(false);
 let i=target.length,j=heard.length,extra=0;
 if(partial) {
  // Ignore the as-yet unread tail and prefer the earliest equally good alignment.
  i=0;
  for(let end=1;end<=target.length;end++) {
   if(costs[end][j]<costs[i][j]) i=end;
  }
 }
 while(i || j) {
  if(i && j && target[i-1].includes(heard[j-1]) && costs[i][j]===costs[i-1][j-1]) {
   matched[--i]=true;
   j--;
  } else if(i && costs[i][j]===costs[i-1][j]+1) i--;
  else if(j && costs[i][j]===costs[i][j-1]+1) {
   j--;
   extra++;
  } else {
   i--;
   j--;
  }
 }
 return {matched,extra};
}
