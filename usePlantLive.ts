import { useState,useEffect,useRef } from 'react'
import mqtt from 'mqtt'
import {pair} from './protocol.mjs'
import {PLANT_PRESETS, type TelemetryReading, type AutomationConfig, type ActivityLogEntry} from './src/shared/types'

export function usePlantLive(lang:string){
  const t=(mn:string,en:string)=>lang==='mn'?mn:en
  const [code,setCode]=useState(()=>sessionStorage.getItem('plant-code')||'')
  const [broker,setBroker]=useState(false)
  const [reading,setReading]=useState<any>(null)
  const [history,setHistory]=useState<TelemetryReading[]>([])
  const [logs,setLogs]=useState<ActivityLogEntry[]>([])
  const [toast,setToast]=useState<any>(null)
  const [busy,setBusy]=useState(false)
  const [profile,setProfile]=useState(()=>JSON.parse(localStorage.getItem('sp-profile-v3')||'{}'))
  const [water,setWater]=useState({count:0,last:null as number|null})
  const session=useRef<any>({})
  const config:AutomationConfig={...PLANT_PRESETS.monstera,plantName:t('Монстера Делициоза','Monstera Deliciosa'),speciesPreset:'monstera',...profile,deviceId:'ESP32-PLANT-01',soilMin:40,soilMax:55,pumpDurationSec:2,lightMinLux:0,lightMaxLux:4095}
  const saveConfig=async(patch:any)=>{
    const {plantName,speciesPreset,tempMin,tempMax,humidityMin,humidityMax}=patch
    const p={plantName,speciesPreset,tempMin,tempMax,humidityMin,humidityMax}
    setProfile(p); localStorage.setItem('sp-profile-v3',JSON.stringify(p))
    setToast({message:t('Ургамлын тохиргоог хадгаллаа','Profile saved')});return true
  }
  useEffect(()=>{const timer=setTimeout(()=>setToast(null),4000);return ()=>clearTimeout(timer)},[toast])
  useEffect(()=>{
    const ctx:any={};session.current=ctx
    setBroker(false);setReading(null);setHistory([]);setBusy(false)
    if(!code)return
    const expire=()=>{setReading(null);ctx.received=0}
    const log=(messageKey:string,category:ActivityLogEntry['category'],params={})=>{
      const item:ActivityLogEntry={id:crypto.randomUUID(),timestamp:Date.now(),category,trigger:'mqtt',messageKey,params}
      setLogs(l=>[item,...l.slice(0,199)])
    }
    pair(code).then(link=>{
      if(ctx.closed)return
      ctx.link=link
      const client=mqtt.connect('wss://broker.emqx.io:8084/mqtt',{clean:true,queueQoSZero:false,reconnectPeriod:3000})
      ctx.client=client
      client.on('connect',()=>{setBroker(true);client.subscribe(link.root+'/state')})
      client.on('close',()=>{if(!ctx.closed){setBroker(false);expire()}})
      client.on('error',()=>{if(!ctx.closed)setBroker(false)})
      client.on('message',async(topic,payload,packet)=>{
        if(packet.retain||topic!==link.root+'/state'||payload.length>1024)return
        const d=await link.read(payload.toString(),ctx.prev).catch(()=>null)
        if(!d||ctx.closed||!client.connected)return
        const old=ctx.prev
        if(old&& (d.boot===old.boot?d.seq<=old.seq:d.time<=old.time))return
        if(!ctx.received)log('log.mqttConnected','system',{broker:'ESP32'})
        if(d.pump && !old?.pump){
          setWater(w=>({count:w.count+1,last:d.time*1000}))
          log('log.pumpManualStart','watering',{duration:2})
        }
        if(!d.pump && old?.pump)log('log.pumpManualStop','watering',{moisture:d.soil})
        if(old&&d.lamp!==old.lamp)log(d.lamp?'log.lightManualOn':'log.lightManualOff','lighting')
        if(old&&d.auto!==old.auto)log(d.auto?'log.modeAuto':'log.modeManual','system')
        if(ctx.pending&&d.ack===ctx.pending){
          ctx.pending=null;clearTimeout(ctx.timeout);setBusy(false)
          setToast({tone:d.ok?'success':'error',message:d.ok?t('ESP32 команд хүлээн авлаа','Command confirmed'):t('ESP32 командыг зөвшөөрсөнгүй','Command rejected')})
        }
        const point={timestamp:d.time*1000,soilMoisture:d.soil>=0?d.soil:NaN,temperature:d.temp??NaN,humidity:d.rh??NaN,light:d.light??NaN,pumpActive:d.pump,growLightActive:d.lamp}
        ctx.prev=d;ctx.received=Date.now()
        setReading({...d,point})
        setHistory(h=>[...h.slice(-2399),point])
      })
    }).catch(()=>setBroker(false))
    const timer=setInterval(()=>{if(ctx.received&&Date.now()-ctx.received>6000)expire()},500)
    return ()=>{ctx.closed=true;clearInterval(timer);clearTimeout(ctx.timeout);ctx.client?.end(true)}
  },[code,lang])
  const sendActuatorCommand=async(p:any,_message?:string)=>{
    const ctx=session.current
    const action=p.mode?(p.mode==='auto'?'auto':'stop'):'pump' in p?(p.pump?'start':'stop'):(p.growLight?'on':'off')
    if(!ctx.client?.connected||!ctx.received||Date.now()-ctx.received>4500||ctx.pending&&action!=='stop')return
    const cmd=await ctx.link.command(ctx.prev,action)
    if(ctx.closed||!ctx.client.connected||ctx.pending&&action!=='stop')return
    ctx.pending=cmd.id;setBusy(true);clearTimeout(ctx.timeout)
    ctx.timeout=setTimeout(()=>{ctx.pending=null;setBusy(false);setToast({tone:'error',message:t('Хариу ирсэнгүй. Төхөөрөмжөө шалгана уу.','No confirmation. Check device.')})},4500)
    ctx.client.publish(ctx.link.root+'/cmd',cmd.wire,{qos:0,retain:false})
  }
  const live=!!reading&&broker
  const d=live?reading:null
  const status=live?t('Шууд холбогдсон','Live'):!code?t('Төхөөрөмж холбох','Pair device'):broker?t('ESP32-ыг хүлээж байна','Waiting for ESP32'):t('Холбогдож байна…','Connecting…')
  const pumpBlocked=!d?.pumpReady||d.soil<0||d.soil>=55||d.cool||d.locked
  const state={config,history,logs,telemetry:d?.point??{timestamp:0,soilMoisture:NaN,temperature:NaN,humidity:NaN,light:NaN},
    connection:{sourceMode:'mqtt' as const},actuators:{mode:d?.auto?'auto' as const:'manual' as const,pumpOn:!!d?.pump,growLightOn:!!d?.lamp,pumpRemainingSec:2,lastWateredAt:water.last,totalWateringsToday:water.count,live,pumpBlocked,canAuto:!!d?.pumpReady&&d.soil>=0&&!d.locked,ledReady:!!d?.ledReady,ready:d?.pumpReady,cool:d?.cool,locked:d?.locked}}
  return {state,status,code,live,loading:false,busyAction:busy?'actuator':null,toast,sendActuatorCommand,saveConfig,
    clearLogs:async()=>{setLogs([]);return true},triggerScenario:(...args:any[])=>{},
    pairDevice:(v:string)=>{sessionStorage.setItem('plant-code',v);setCode(v);setWater({count:0,last:null});setLogs([])}}
}
