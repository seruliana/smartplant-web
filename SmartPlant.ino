// Classic ESP32 DevKit. Install DHT sensor library (Adafruit), Unified Sensor,
// PubSubClient and ArduinoJson 7. Edit locally only. Never commit Wi-Fi secrets.
#include <WiFi.h>
#include <Preferences.h>
#include <DHT.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <mbedtls/md.h>
#include <esp_random.h>
#include <time.h>

#include <stdint.h>
#include <string.h>

// All times are monotonic milliseconds. The controller owns both outputs.
struct Control {
  bool pump=false, automatic=false, lamp=false, valid=false, used=false;
  unsigned dry=0, doses=0;
  uint32_t since=0, lit=0;
  int moisture=-1;
  bool cooling(uint32_t now) const { return used && now-since<300000; }
  void tick(uint32_t now){
    if(pump && now-since>=2000) pump=false;
    if(lamp && now-lit>=3600000) lamp=false;
  }
  bool start(uint32_t now){
    if(!valid || pump || cooling(now) || doses>=3 || moisture>=55) return false;
    pump=used=true; since=now; doses++; dry=0;
    return true;
  }
  void sample(int pct,uint32_t now){
    valid=pct>=0 && pct<=100;
    moisture=pct;
    if(!valid){ pump=automatic=false; dry=0; return; }
    if(pct>=55) { pump=false; doses=0; }
    dry=automatic && pct<40 ? (dry<3?dry+1:3) : 0;
    if(dry>=3) start(now);
  }
  bool command(const char* cmd,uint32_t now){
    if(!strcmp(cmd,"stop")){pump=automatic=false;dry=0;return true;}
    if(!strcmp(cmd,"auto") && valid && doses<3){automatic=true;return true;}
    if(!strcmp(cmd,"start")) return start(now);
    if(!strcmp(cmd,"on")){lamp=true;lit=now;return true;}
    if(!strcmp(cmd,"off")){lamp=false;return true;}
    return false;
  }
};


#include <Wire.h>
constexpr int OLED_SDA_PIN=21, OLED_SCL_PIN=22;
uint8_t oledAddr=0, oledBuf[1024]={};
void oledCmd(uint8_t c) {
  if (!oledAddr) return;
  Wire.beginTransmission(oledAddr);
  Wire.write(0x00);
  Wire.write(c);
  Wire.endTransmission();
}
void oledFlush() {
  if (!oledAddr) return;
  for (uint8_t p = 0; p < 8; ++p) {
    oledCmd(0xB0 | p);
    oledCmd(0x00);
    oledCmd(0x10);
    for (int col = 0; col < 128; col += 16) {
      Wire.beginTransmission(oledAddr);
      Wire.write(0x40);
      Wire.write(&oledBuf[p * 128 + col], 16);
      Wire.endTransmission();
    }
  }
}
void oledPixel(int x, int y) {
  if (x < 0 || x >= 128 || y < 0 || y >= 64) return;
  oledBuf[(y >> 3) * 128 + x] |= (1 << (y & 7));
}
const uint8_t* oledGlyph(char c) {
  if (c >= 'a' && c <= 'z') c -= 32;
  static const uint8_t gSpace[5] = {0x00,0x00,0x00,0x00,0x00};
  static const uint8_t gDot[5]   = {0x00,0x60,0x60,0x00,0x00};
  static const uint8_t gColon[5] = {0x00,0x36,0x36,0x00,0x00};
  static const uint8_t gDash[5]  = {0x08,0x08,0x08,0x08,0x08};
  static const uint8_t gPct[5]   = {0x23,0x13,0x08,0x64,0x62};
  static const uint8_t gDeg[5]   = {0x00,0x06,0x09,0x06,0x00};
  static const uint8_t gNum[10][5] = {
    {0x3E,0x51,0x49,0x45,0x3E},{0x00,0x42,0x7F,0x40,0x00},{0x42,0x61,0x51,0x49,0x46},
    {0x21,0x41,0x45,0x4B,0x31},{0x18,0x14,0x12,0x7F,0x10},{0x27,0x45,0x45,0x45,0x39},
    {0x3C,0x4A,0x49,0x49,0x30},{0x01,0x71,0x09,0x05,0x03},{0x36,0x49,0x49,0x49,0x36},
    {0x06,0x49,0x49,0x29,0x1E}
  };
  if (c >= '0' && c <= '9') return gNum[c - '0'];
  switch (c) {
    case '.': return gDot;  case ':': return gColon; case '-': return gDash;
    case '%': return gPct;  case '*': return gDeg;
    case 'A': { static const uint8_t g[5]={0x7E,0x11,0x11,0x11,0x7E}; return g; }
    case 'C': { static const uint8_t g[5]={0x3E,0x41,0x41,0x41,0x22}; return g; }
    case 'E': { static const uint8_t g[5]={0x7F,0x49,0x49,0x49,0x41}; return g; }
    case 'F': { static const uint8_t g[5]={0x7F,0x09,0x09,0x09,0x01}; return g; }
    case 'G': { static const uint8_t g[5]={0x3E,0x41,0x49,0x49,0x7A}; return g; }
    case 'H': { static const uint8_t g[5]={0x7F,0x08,0x08,0x08,0x7F}; return g; }
    case 'I': { static const uint8_t g[5]={0x00,0x41,0x7F,0x41,0x00}; return g; }
    case 'L': { static const uint8_t g[5]={0x7F,0x40,0x40,0x40,0x40}; return g; }
    case 'M': { static const uint8_t g[5]={0x7F,0x02,0x0C,0x02,0x7F}; return g; }
    case 'N': { static const uint8_t g[5]={0x7F,0x04,0x08,0x10,0x7F}; return g; }
    case 'O': { static const uint8_t g[5]={0x3E,0x41,0x41,0x41,0x3E}; return g; }
    case 'P': { static const uint8_t g[5]={0x7F,0x09,0x09,0x09,0x06}; return g; }
    case 'Q': { static const uint8_t g[5]={0x3E,0x41,0x51,0x21,0x5E}; return g; }
    case 'R': { static const uint8_t g[5]={0x7F,0x09,0x19,0x29,0x46}; return g; }
    case 'S': { static const uint8_t g[5]={0x46,0x49,0x49,0x49,0x31}; return g; }
    case 'T': { static const uint8_t g[5]={0x01,0x01,0x7F,0x01,0x01}; return g; }
    case 'U': { static const uint8_t g[5]={0x3F,0x40,0x40,0x40,0x3F}; return g; }
    case 'W': { static const uint8_t g[5]={0x3F,0x40,0x38,0x40,0x3F}; return g; }
    default: return gSpace;
  }
}
void oledText(int x, int y, const char *s, int scale) {
  while (*s) {
    const uint8_t *g = oledGlyph(*s++);
    for (int col = 0; col < 5; ++col) {
      for (int row = 0; row < 7; ++row) {
        if (g[col] & (1 << row)) {
          for (int dx = 0; dx < scale; ++dx)
            for (int dy = 0; dy < scale; ++dy)
              oledPixel(x + col * scale + dx, y + row * scale + dy);
        }
      }
    }
    x += 6 * scale;
  }
}
void oledInit() {
  Wire.begin(OLED_SDA_PIN, OLED_SCL_PIN);
  Wire.setClock(400000);
  for (uint8_t addr : { uint8_t(0x3C), uint8_t(0x3D) }) {
    Wire.beginTransmission(addr);
    if (Wire.endTransmission() == 0) { oledAddr = addr; break; }
  }
  if (!oledAddr) {
    Serial.println("OLED not detected on SDA=21 SCL=22.");
    return;
  }
  static const uint8_t initSeq[] = {
    0xAE, 0xD5, 0x80, 0xA8, 0x3F, 0xD3, 0x00, 0x40,
    0x8D, 0x14, 0x20, 0x02, 0xA1, 0xC8, 0xDA, 0x12,
    0x81, 0xCF, 0xD9, 0xF1, 0xDB, 0x40, 0xA4, 0xA6, 0xAF
  };
  for (uint8_t c : initSeq) oledCmd(c);
  memset(oledBuf, 0, sizeof(oledBuf));
  oledText(10, 4, "SMART PLANT", 1);
  oledText(10, 28, "STARTING...", 1);
  oledFlush();
  Serial.printf("OLED ready at 0x%02X (SDA=21, SCL=22)\n", oledAddr);
}

void drawPanel(int soil,float temp,float rh,bool running,bool online){
  if(!oledAddr) return;
  memset(oledBuf,0,sizeof oledBuf);
  char line[32];
  oledText(0,4,"SMART PLANT",1);
  oledText(92,4,online?"MQTT":"OFF",1);
  snprintf(line,sizeof line,"%.1f*C",temp);
  oledText(8,20,isfinite(temp)?line:"--.-*C",2);
  snprintf(line,sizeof line,"HUM: %.1f%%",rh);
  oledText(0,44,isfinite(rh)?line:"HUM: --.-%",1);
  snprintf(line,sizeof line,"SOIL:%d%% P:%s",soil,running?"ON":"OFF");
  oledText(0,55,soil<0?"SOIL: ERR":line,1);
  oledFlush();
}


const char* WIFI_NAME="YOUR_2.4_GHZ_WIFI";
const char* WIFI_PASSWORD="YOUR_PASSWORD";
constexpr int SOIL=34, LIGHT=32, PUMP=25, STRIP=26;
constexpr int DRY=3800, WET=2000; // confirm using your own probe
constexpr bool PUMP_ACTIVE_LOW=false; // true ONLY for a verified active-low driver
constexpr bool PUMP_READY=false, LED_READY=false; // set independently after bench checks

DHT dht(27,DHT22);
Control ctl;
WiFiClient socketClient;
PubSubClient broker(socketClient);
String secret, root, bootId;
QueueHandle_t readings, commands;
volatile bool online=false;
struct Reading {
  int soil,raw,light;
  float temp,rh;
  bool pump,automatic,lamp,cool,locked,ok;
  char ack[20];
};
struct Request { char action[10],id[20]; uint32_t arrival; };
void sendReading(const Reading &r);
Reading state{};
uint32_t serialNo=0, latest=0, consumed=0;
uint32_t recent[4]={}, issued[4]={};

String randomId(){
  char buf[33];
  for(int i=0;i<4;i++) snprintf(buf+i*8,9,"%08lx",(unsigned long)esp_random());
  return String(buf);
}
String signText(const String &data){
  unsigned char digest[32];
  auto md=mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
  if(!md || mbedtls_md_hmac(md,(const unsigned char*)secret.c_str(),secret.length(),
        (const unsigned char*)data.c_str(),data.length(),digest)) return "";
  char out[65];
  for(int i=0;i<32;i++) snprintf(out+i*2,3,"%02x",digest[i]);
  return String(out);
}
void receiveCommand(char*,byte* bytes,unsigned int len){
  if(len<68 || len>350) return;
  String wire;
  wire.reserve(len);
  for(unsigned i=0;i<len;i++) wire+=(char)bytes[i];
  if(wire[64]!='.') return;
  String body=wire.substring(65);
  String mac=signText("cmd:"+body);
  if(mac.length()!=64) return;
  unsigned diff=0;
  for(int i=0;i<64;i++) diff|=mac[i]^wire[i];
  if(diff) return;
  JsonDocument d;
  if(deserializeJson(d,body) || bootId!=(d["boot"]|"")) return;
  uint32_t seq=d["seq"]|0u;
  bool stopping=strcmp(d["action"]|"","stop")==0;
  if(!seq || (!stopping && seq<=consumed) || seq!=recent[seq%4] || millis()-issued[seq%4]>4500) return;
  Request req{};
  strlcpy(req.action,d["action"]|"",sizeof req.action);
  strlcpy(req.id,d["id"]|"",sizeof req.id);
  req.arrival=millis();
  if(strlen(req.id)!=16) return;
  consumed=stopping ? latest : seq;
  xQueueOverwrite(commands,&req);
}
void sendReading(const Reading &r){
  JsonDocument d;
  d["boot"]=bootId; d["seq"]=++serialNo; d["time"]=time(nullptr);
  d["soil"]=r.soil; d["raw"]=r.raw; d["light"]=r.light;
  d["temp"]=r.temp; d["rh"]=r.rh;
  d["pump"]=r.pump; d["auto"]=r.automatic; d["lamp"]=r.lamp;
  d["cool"]=r.cool; d["locked"]=r.locked;
  d["pumpReady"]=PUMP_READY; d["ledReady"]=LED_READY;
  d["ack"]=r.ack; d["ok"]=r.ok;
  String body;
  serializeJson(d,body);
  String sig=signText("state:"+body);
  if(sig.length()!=64) return;
  latest=serialNo;
  recent[latest%4]=latest; issued[latest%4]=millis();
  if(!broker.publish((root+"/state").c_str(),(sig+"."+body).c_str(),false)) broker.disconnect();
}
// Keep blocking DNS, Wi-Fi and MQTT work away from the motor timer.
void networkTask(void*){
  broker.setServer("broker.emqx.io",1883);
  broker.setBufferSize(1024);
  broker.setSocketTimeout(3);
  broker.setCallback(receiveCommand);
  uint32_t retry=millis()-20000;
  for(;;){
    if(WiFi.status()!=WL_CONNECTED){
      online=false;
      if(millis()-retry>=20000){retry=millis(); WiFi.reconnect();}
      vTaskDelay(pdMS_TO_TICKS(250)); continue;
    }
    if(!broker.connected()){
      online=false;
      if(!broker.connect(("sp-"+bootId.substring(0,16)).c_str()) ||
         !broker.subscribe((root+"/cmd").c_str())){
        broker.disconnect(); vTaskDelay(pdMS_TO_TICKS(3000)); continue;
      }
      Serial.println("MQTT subscribed. Waiting for time sync.");
    }
    online=broker.loop() && time(nullptr)>1700000000;
    Reading r;
    if(online && xQueueReceive(readings,&r,0)==pdTRUE) sendReading(r);
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}
void outputs(){
  digitalWrite(PUMP,(PUMP_READY && ctl.pump)^PUMP_ACTIVE_LOW);
  digitalWrite(STRIP,LED_READY && ctl.lamp);
}
void setup(){
  Serial.begin(115200);
  digitalWrite(PUMP,PUMP_ACTIVE_LOW); pinMode(PUMP,OUTPUT);
  digitalWrite(STRIP,LOW); pinMode(STRIP,OUTPUT); outputs();
  dht.begin(); oledInit();
  WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_NAME,WIFI_PASSWORD);
  configTime(0,0,"pool.ntp.org","time.google.com");
  Preferences prefs;
  prefs.begin("plant",false);
  secret=prefs.getString("pair","");
  if(secret.length()!=32){ secret=randomId(); prefs.putString("pair",secret); }
  prefs.end();
  bootId=randomId();
  root="smartplant/v3/"+signText("topic").substring(0,24);
  Serial.println("Private pairing code: "+secret);
  readings=xQueueCreate(1,sizeof(Reading)); commands=xQueueCreate(1,sizeof(Request));
  if(!commands || !readings || xTaskCreate(networkTask,"mqtt",10240,nullptr,1,nullptr)!=pdPASS){
    Serial.println("Network task failed. Outputs disabled.");
    while(true) delay(1000);
  }
}
void loop(){
  static uint32_t sampled=millis()-2500, reported=millis()-1500;
  uint32_t now=millis();
  bool changed=false;
  bool prev=ctl.pump, wasLit=ctl.lamp;
  ctl.tick(now); outputs();
  if(now-sampled>=2500 && !ctl.pump){
    sampled=now;
    state.temp=dht.readTemperature(); state.rh=dht.readHumidity();
    state.light=analogRead(LIGHT);
    int sum=0;
    for(int i=0;i<8;i++) sum+=analogRead(SOIL);
    state.raw=sum/8;
    int pct=(state.raw< WET-400 || state.raw>DRY+200 || state.raw<=5 || state.raw>=4090 || DRY<=WET)
       ? -1 : constrain((DRY-state.raw)*100/(DRY-WET),0,100);
    now=millis();
    ctl.sample(pct,now);
    changed=true;
    Serial.printf("Soil ADC %d, %d%%, WiFi %d, MQTT/time %d\n",state.raw,pct,WiFi.status(),online);
    if(!ctl.pump) drawPanel(pct,state.temp,state.rh,false,online);
  }
  Request req;
  if(xQueueReceive(commands,&req,0)==pdTRUE){
    now=millis();
    bool allowed=!strcmp(req.action,"stop") || !strcmp(req.action,"off") ||
      (now-req.arrival<1000 && ((!strcmp(req.action,"on"))?LED_READY:PUMP_READY));
    state.ok=allowed && ctl.command(req.action,now);
    strlcpy(state.ack,req.id,sizeof state.ack);
    changed=true;
  }
  ctl.tick(millis()); outputs();
  if(changed || prev!=ctl.pump || wasLit!=ctl.lamp || now-reported>=1500){
    reported=now;
    state.soil=ctl.moisture; state.pump=ctl.pump; state.automatic=ctl.automatic;
    state.lamp=ctl.lamp; state.cool=ctl.cooling(now); state.locked=ctl.doses>=3;
    xQueueOverwrite(readings,&state);
  }
  delay(5);
}
