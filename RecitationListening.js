import React, { memo, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet, Text, View } from "react-native";
import { subscribeToRecitationLevel } from "./useRecitationCheck";

const barRanges=[[0.24,0.62],[0.38,0.92],[0.46,1],[0.3,0.78],[0.22,0.56]];

export default memo(function RecitationListening({label,palette}) {
 const pulse=useRef(new Animated.Value(0)).current;
 const level=useRef(new Animated.Value(0)).current;
 const [reduceMotion,setReduceMotion]=useState(true);
 const color=palette.isDark ? "#62e6aa" : "#16754f";

 useEffect(()=>{
  let active=true;
  AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(active) setReduceMotion(value);}).catch(()=>{});
  const subscription=AccessibilityInfo.addEventListener("reduceMotionChanged",setReduceMotion);
  return ()=>{
   active=false;
   subscription.remove();
  };
 },[]);

 useEffect(()=>{
  if(reduceMotion) {
   pulse.setValue(0);
   level.setValue(0);
   return;
  }
  const loop=Animated.loop(Animated.timing(pulse,{toValue:1,duration:1050,useNativeDriver:true,isInteraction:false}));
  loop.start();
  const subscription=subscribeToRecitationLevel(({value})=>{
   if(!Number.isFinite(value)) return;
   const amplitude=Math.max(0,Math.min(1,(value+1)/9));
   Animated.timing(level,{toValue:amplitude,duration:105,useNativeDriver:true,isInteraction:false}).start();
  });
  return ()=>{
   subscription?.remove();
   loop.stop();
   level.stopAnimation();
  };
 },[level,pulse,reduceMotion]);

 return <View style={[styles.status,{backgroundColor:palette.soft,borderColor:palette.border}]}>
  <View style={styles.indicator} accessible={false} importantForAccessibility="no-hide-descendants">
   {!reduceMotion ? <Animated.View style={[styles.ring,{backgroundColor:color,
    opacity:pulse.interpolate({inputRange:[0,1],outputRange:[0.3,0]}),
    transform:[{scale:pulse.interpolate({inputRange:[0,1],outputRange:[0.65,1.7]})}],
   }]}/> : null}
   <View style={[styles.dot,{backgroundColor:color}]}/>
  </View>
  <Text accessibilityLiveRegion="polite" style={[styles.label,{color:palette.text}]}>{label}</Text>
  <View style={styles.wave} accessible={false} importantForAccessibility="no-hide-descendants">
   {barRanges.map((range,index)=><Animated.View key={index} style={[styles.bar,{backgroundColor:color,
    transform:[{scaleY:level.interpolate({inputRange:[0,1],outputRange:range})}],
   }]}/>)}
  </View>
 </View>;
});

const styles=StyleSheet.create({
 status:{alignSelf:"stretch",minHeight:48,borderRadius:13,borderWidth:1,paddingHorizontal:12,paddingVertical:8,
  flexDirection:"row",alignItems:"center",gap:9},
 indicator:{width:18,height:18,alignItems:"center",justifyContent:"center"},
 dot:{width:8,height:8,borderRadius:4},
 ring:{position:"absolute",width:14,height:14,borderRadius:7},
 label:{flex:1,fontSize:13,fontWeight:"700"},
 wave:{flexDirection:"row",gap:3,alignItems:"center",height:26},
 bar:{width:3,height:23,borderRadius:2},
});
