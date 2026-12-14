const enc=new TextEncoder()
const hex=buf=>Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('')
export async function pair(code){
  if(!/^[a-f0-9]{32}$/.test(code)) throw Error('Invalid pairing code')
  const key=await crypto.subtle.importKey('raw',enc.encode(code),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
  const sign=async msg=>hex(await crypto.subtle.sign('HMAC',key,enc.encode(msg)))
  const root='smartplant/v3/'+(await sign('topic')).slice(0,24)
  return {root,async read(wire,prev,now=Date.now()){
    if(wire.length>1024 || !/^[a-f0-9]{64}\./.test(wire)) return null
    const body=wire.slice(65)
    const sig=Uint8Array.from(wire.slice(0,64).match(/../g),x=>parseInt(x,16))
    if(!await crypto.subtle.verify('HMAC',key,sig,enc.encode('state:'+body))) return null
    const d=JSON.parse(body)
    if(!Number.isInteger(d.time)||Math.abs(now-d.time*1000)>6500||!Number.isInteger(d.seq)) return null
    if(prev && (d.boot===prev.boot ? d.seq<=prev.seq : d.time<=prev.time)) return null
    return d
  },async command(state,action){
    const id=hex(crypto.getRandomValues(new Uint8Array(8)))
    const body=JSON.stringify({boot:state.boot,seq:state.seq,action,id})
    return {id,wire:(await sign('cmd:'+body))+'.'+body}
  }}
}
