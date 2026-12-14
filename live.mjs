import mqtt from 'mqtt'
import {pair} from './protocol.mjs'
import './garden.css'
const $=id=>document.getElementById(id)
let mn=localStorage.getItem('plant-lang')==='mn'
const t=(en,m)=>mn?m:en
document.documentElement.lang=mn?'mn':'en'
$('root').innerHTML=`
<main>
<header><b><i>✳</i> Smart Plant</b><button id="lang">${mn?'English':'Монгол'}</button></header>
<section class="hero">
<small>ESP32 &nbsp; / &nbsp; 01</small><h1>${t('Plant monitor','Ургамлын хяналт')}</h1>
<div id="signal" role="status"></div>
<form id="pair"><input aria-label="Pairing code" type="password" id="code" minlength="32" maxlength="32" pattern="[a-fA-F0-9]{32}" autocomplete="off" required placeholder="${t('Private pairing code','Холбох нууц код')}">
<button>${t('Connect','Холбох')}</button></form>
<p id="help">${t('Upload SmartPlant.ino, then copy the code from Serial Monitor at 115200 baud.','SmartPlant.ino-г суулгаад Serial Monitor (115200) дээрх кодыг оруулна уу.')}</p>
<button id="forget" hidden>${t('Disconnect','Салгах')}</button>
</section>
<div class="sensors">${[['soil',t('Soil moisture','Хөрсний чийг')],['temp',t('Temperature','Температур')],['rh',t('Air humidity','Агаарын чийг')],['light',t('Light · ADC','Гэрэл · ADC')]].map(([id,label])=>'<article>'+label+'<strong id="'+id+'">—</strong></article>').join('')}</div>
<section class="plot"><div class="row"><b>${t('Soil trend','Хөрсний чийгийн өөрчлөлт')}</b><span id="raw"></span></div>
<svg viewBox="0 0 800 90" preserveAspectRatio="none" role="img" aria-label="Soil moisture 0–100%"><path d="M0 53 H800" stroke="#be8744" stroke-dasharray="5 6"/><polyline id="trend" fill="none" stroke="#157458" stroke-width="3"/></svg>
<small>${t('Last 80 reports · dashed line at 40%','Сүүлийн 80 мэдээ · тасархай шугам 40%')}</small></section>
<div class="controls"><section><div class="row"><h2>${t('Water pump','Усны насос')}</h2><b id="pump"></b></div>
<p id="mode"></p>
<div class="actions"><button id="start">${t('Start · 2 s','Асаах · 2 сек')}</button><button id="stop">${t('Stop','Зогсоох')}</button><button id="auto">${t('Enable auto','Автомат')}</button></div>
<p>${t('Auto waters after three readings below 40%. Stop also cancels Auto. Wait 5 min between doses.','Чийг 3 удаа дараалан 40%-аас бага бол 2 секунд усална. Зогсоох товч автомат горимыг цуцална. Усалгаа хооронд 5 минут хүлээнэ.')}</p></section>
<section><div class="row"><h2>${t('LED strip','LED гэрэл')}</h2><b id="lamp"></b></div>
<p id="led"></p><div class="actions"><button id="on">${t('Turn on','Асаах')}</button><button id="off">${t('Turn off','Унтраах')}</button></div>
<p>${t('Automatic shutoff after 1 hour.','1 цагийн дараа автоматаар унтарна.')}</p></section></div>
<div id="notice" role="status"></div>
<footer>${t('Public MQTT · signed data · no flow sensor','Нийтийн MQTT · баталгаажсан өгөгдөл · урсгал хэмжихгүй')} <a href="#demo" id="demo">${t('Open simulator','Туршилтын горим')} ↗</a></footer>
</main>`
let link,client,d,pending,timeout,history=[],received=0
const actions=['start','stop','auto','on','off']
const fresh=()=>client?.connected && d && Date.now()-received<6000 && Math.abs(Date.now()-d.time*1000)<6500
function render(){
 const live=fresh(), s=live?d:null
 $('signal').textContent=live?'● '+t('Live','Шууд')+' · '+new Date(d.time*1000).toLocaleTimeString():!client?t('Device not paired','Төхөөрөмж холбогдоогүй'):!client.connected?t('Connecting to broker…','Серверт холбогдож байна…'):d?t('Offline · readings expired','Холболт тасарсан'):t('Waiting for ESP32 · check code and Wi-Fi','ESP32 хүлээж байна · код, Wi-Fi шалгана уу')
 $('signal').className=live?'live':''
 for(const [k,unit] of [['soil','%'],['temp','°C'],['rh','%'],['light','']]){
  $(k).textContent=Number.isFinite(s?.[k]) && !(k==='soil'&&s.soil<0)?(+s[k].toFixed(1))+unit:'—'
 }
 $('raw').textContent=s?'ADC '+s.raw:''
 $('trend').setAttribute('points',s?history.map((v,i)=>(800-(history.length-1-i)*10)+','+(85-v*.8)).join(' '):'')
 for(const k of ['pump','lamp']) $(k).textContent=!s?'—':s[k]?t('On','Асаалттай'):t('Off','Унтраалттай')
 $('mode').textContent=!s?'—':!s.pumpReady?t('Setup · pump disabled','Насос идэвхгүй'):s.soil<0?t('Check soil probe','Мэдрэгчээ шалгана уу'):(s.auto?t('Auto','Автомат'):t('Manual','Гар удирдлага'))+(s.locked?t(' · dose limit',' · хязгаарт хүрсэн'):s.cool?t(' · soaking',' · хүлээнэ'):s.soil>=55?t(' · wet',' · чийгтэй'):'')
 $('led').textContent=!s?'—':s.ledReady?'GPIO 26':t('Setup · LED disabled','LED идэвхгүй')
 for(const a of actions) $(a).disabled=!live || !!pending
 if(!s)return
 $('stop').disabled=!s.pumpReady
 $('start').disabled ||= !s.pumpReady||s.soil<0||s.soil>=55||s.cool||s.locked||s.pump
 $('auto').disabled ||= !s.pumpReady||s.auto||s.soil<0||s.locked
 $('on').disabled ||= !s.ledReady||s.lamp
 $('off').disabled ||= !s.ledReady||!s.lamp
}
function notice(msg){$('notice').textContent=msg}
async function connect(code){
 link=await pair(code)
 sessionStorage.setItem('plant-code',code)
 $('pair').hidden=$('help').hidden=true
 $('forget').hidden=false
 client=mqtt.connect('wss://broker.emqx.io:8084/mqtt',{clean:true,queueQoSZero:false,reconnectPeriod:3000})
 client.on('connect',()=>client.subscribe(link.root+'/state'))
 client.on('close',()=>{received=0;render()})
 client.on('error',()=>notice(t('Broker error. Retrying…','Дахин холбогдож байна…')))
 client.on('message',async(topic,payload,packet)=>{
  if(packet.retain||topic!==link.root+'/state'||payload.length>1024)return
  const next=await link.read(payload.toString(),d).catch(()=>null)
  if(!next||d&&next.boot===d.boot&&next.seq<=d.seq)return
  if(!d||d.boot!==next.boot||!fresh()||next.soil<0)history=[]
  d=next;received=Date.now()
  if(d.soil>=0)history=[...history.slice(-79),d.soil]
  if(pending&&d.ack===pending){
    pending=null;clearTimeout(timeout)
    notice(d.ok?t('Confirmed by ESP32','ESP32 баталгаажууллаа'):t('Blocked by controller','Удирдлага зөвшөөрсөнгүй'))
  }
  render()
 })
 render()
}
async function send(action){
 if(!fresh()||$(action).disabled)return
 const cmd=await link.command(d,action)
 if(!fresh())return
 pending=cmd.id;clearTimeout(timeout)
 notice(t('Waiting for confirmation…','Хариу хүлээж байна…'))
 render()
 client.publish(link.root+'/cmd',cmd.wire,{qos:0,retain:false})
 timeout=setTimeout(()=>{pending=null;notice(t('Unconfirmed. Check outputs before retrying.','Баталгаажаагүй. Төхөөрөмжөө шалгана уу.'));render()},4500)
}
for(const a of actions) $(a).onclick=()=>send(a)
$('lang').onclick=()=>{localStorage.setItem('plant-lang',mn?'en':'mn');location.reload()}
$('demo').onclick=e=>{e.preventDefault();location.hash='demo';location.reload()}
$('forget').onclick=()=>{sessionStorage.removeItem('plant-code');location.reload()}
$('pair').onsubmit=e=>{e.preventDefault();connect($('code').value.trim().toLowerCase()).catch(()=>notice('Check code and HTTPS'))}
render();setInterval(render,500)
if(sessionStorage.getItem('plant-code'))connect(sessionStorage.getItem('plant-code')).catch(()=>sessionStorage.removeItem('plant-code'))
