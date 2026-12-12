// Tracking pass. Same rectilinear camera and metric coordinates as train.py.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <vector>
using namespace std;
constexpr int frames=800; // 480 m at 36 m/s, 60 fps
// The portrait camera keeps the same horizontal field and opens up vertically.
#ifdef PORTRAIT
constexpr int W=960,H=1152,lift=336;
#else
constexpr int W=1920,H=960,lift=0;
#endif
constexpr int N=W*H;
constexpr float scale=W/1920.f;
struct Color {
 float r,g,b;
 Color operator*(float f)const{return {r*f,g*f,b*f};}
 Color operator+(Color c)const{return {r+c.r,g+c.g,b+c.b};}
};
struct Point {float x,y,z;};
unsigned char train[N*4],sky[N*3],out[N*3];
Color frame[N],accum[N];
constexpr Color ice{207,222,241},white{255,253,248},iron{51,61,80},gold{255,204,139};
float sat(float x){return clamp(x,0.f,1.f);}
float fract(float x){return x-floorf(x);}
Color mix(Color a,Color b,float f){return a*(1-f)+b*f;}
mt19937 rng;
float rnd(){return rng()*(1./4294967296.);}
Point proj(float x,float y,float z){
 x+=18;y-=15;
 float f=W*1.13f/(x*.8906607f-y*.4546685f);
 return {W*.5f-f*(x*.4546685f+y*.8906607f),lift+W*.268f-f*(z-2.68f),f};
}
void spot(float x,float y,float w,float h,Color c,float alpha,bool add=false){
 int lo=max(0,int(x-w)),hi=min(W,int(x+w+1));
 if(lo>=hi)return;
 for(int j=max(0,int(y-h));j<min(H,int(y+h+1));j++){
   float v=(j-y)/h;
   for(int i=lo;i<hi;i++){
     float u=(i-x)/w,k=max(0.f,1-u*u-v*v);
     Color &p=frame[j*W+i];
     float a=alpha*k*k;
     p=add?p+c*a:mix(p,c,a);
   }
 }
}
void line(Point a,Point b,float radius,Color c,float alpha){
 float dx=b.x-a.x,dy=b.y-a.y;
 int steps=1+int(max(abs(dx),abs(dy))*1.15);
 for(int k=0;k<=steps;k++){
   float t=float(k)/steps,r=radius*(a.z+(b.z-a.z)*t);
   float x=a.x+dx*t,y=a.y+dy*t;
   if(x< -r-2||x>W+r+2||y< -r-2||y>H+r+2)continue;
   spot(x,y,r+1.08,r+1.08,c,alpha*min(1.f,1.4f*r));
 }
}
#include "plate.h"
float travel;
float curve(float x){
 constexpr float k=.0130899694f;
 float p=travel*k;
 return (1.f/1750)/(k*k)*(cos(p)-cos(k*x-p)+k*x*sin(p));
}
Point onTrack(float x,float y,float z){return proj(x,y+curve(x),z);}
#include "landscape.h"
// Illustrative span geometry. The wire traverses the head laterally.
// Its height drives a two-link arm with fixed lengths and a sprung shoe.
float heightAt(float x){
 float phase=(x+5-travel)*.104719755f;
 float gap=x-32.55f;
 return 5.58f+.033f*cos(phase)+.028f*sin(phase*.5f)+.007f*cos(phase*3)
        +.022f*exp(-gap*gap*.08f);
}
Point contact(float x){
 float u=fract((x+5-travel)/120.f);
 return onTrack(x,.19f*(4*abs(u-.5f)-1),heightAt(x));
}
void collector(){
 constexpr float bx=32.45f,bz=4.33f,hx=32.55f,L1=1.724f,L2=1.829f;
 float hz=heightAt(hx)-.024f;
 float dz=hz-.063f-bz+.006f*sin(travel*.78539816f),dx=hx-bx;
 float length=hypot(dx,dz),a=(L1*L1-L2*L2+length*length)/(2*length);
 float b=sqrt(L1*L1-a*a);
 float ex=bx+(dx*a-dz*b)/length,ez=bz+(dz*a+dx*b)/length;
 Color steel{31,39,58},rim{161,159,153};
 for(float side:{-.38f,.38f}){
   auto base=onTrack(bx,side,bz),elbow=onTrack(ex,side,ez),joint=onTrack(hx,side,dz+bz);
   line(base,elbow,.048,steel,.99);
   line(elbow,joint,.03,steel,.99);
   line(onTrack(ex,side,ez+.03),onTrack(hx,side,dz+bz+.03),.009,rim,.89);
   line(base,onTrack((bx+ex)*.5f,-side,(bz+ez)*.5f),.021,iron,.94);
   line(joint,onTrack(hx,side,hz),.033,steel,.98);
   spot(elbow.x,elbow.y,5*scale,5*scale,steel,1);
   spot(elbow.x,elbow.y,1.7,1.7,rim,.89);
 }
 line(onTrack(ex,-.48,ez),onTrack(ex,.48,ez),.044,steel,.95);
 for(float x:{hx-.10f,hx+.10f}){
   line(onTrack(x,-.87,hz),onTrack(x,.87,hz),.028,steel,1);
   for(float side:{-1.f,1.f}){
     line(onTrack(x,.87*side,hz),onTrack(x,1.06*side,hz-.17),.022,steel,.91);
   }
 }
}
void wire(){
 for(int i=-8;i<=14;i++){
   float x=travel-5+i*60;
   if(x>760||x+60< -13)continue;
   if(x>=-9){
     auto p=[&](float y,float z){return onTrack(x,y,z);};
     float a=.83f*expf(-.010f*max(0.f,x-86))*sat((760-x)/200);
     for(float d:{-.14f,.14f})line(p(-3.65+d,-.52),p(-3.65+d,7.3),.038,iron,a);
     for(int j=0;j<17;j++){
       float d=j%2?.14:-.14;
       line(p(-3.65+d,j*.43),p(-3.65-d,j*.43+.43),.015,iron,a);
     }
     line(p(-3.65,5.36),p(.37,6.74),.031,iron,a);
     line(p(-3.65,7.1),p(.37,6.74),.018,iron,a);
     line(p(-1.24,6.2),contact(x),.022,iron,a);
     for(int j=0;j<6;j++)line(p(-3.15+j*.056,5.46+j*.02),p(-3.15+j*.056,5.62+j*.02),.018,iron,a);
   }
   float haze=expf(-.012f*max(0.f,x-130))*sat((760-x)/200);
   auto cat=[&](int n){float u=n/12.f;return onTrack(max(-13.f,x+5*n),0,6.68-3.06*u*(1-u));};
   for(int j=0;j<12;j++){
     if(x+5*j+5< -13)continue;
     line(contact(max(-13.f,x+5*j)),contact(x+5*j+5),.014,iron,.78*haze);
     line(cat(j),cat(j+1),.012,iron,.8*haze);
     if(j%2 && x+5*j>=-13)line(cat(j),contact(x+5*j),.006,iron,.59*haze);
   }
 }

}
void bush(float x,float y,float h,float base,float opacity){
 Point p=proj(x,y,base);
 float size=p.z*h;
 if(opacity<.01)return;
 if(p.x<-size||p.x>W+size||p.z<=0)return;
 Color dark=mix(ice,Color{88,66,63},opacity);
 spot(p.x,p.y,1+size,1+.116*size,{120,143,178},opacity*.53);
 for(int j=0;j<15;j++){
   float u=(rnd()-.5f)*1.5,v=(1-abs(u)*.61)*(.45+.55*rnd());
   Point a=p;
   for(int k=1;k<=4;k++){
     float d=k*.25;
     Point b={p.x+size*(u*d+(rnd()-.5f)*.13f),p.y-size*d*v,p.z};
     line(a,b,.004*h,mix(dark,gold,.24*rnd()),.77);
     if(k>1){
       Point c={a.x+size*(rnd()-.47f)*.48f,b.y-size*.071f,p.z};
       line(a,c,.0028*h,dark,.63);
       spot(c.x,c.y,1+size*.036,1+size*.012,white,.68);
       for(int m=0;m<3;m++){
         Point twig={c.x+size*(rnd()-.5f)*.22f,c.y-size*rnd()*.13f,p.z};
         line(c,twig,.0019*h,dark,.48);
         spot(twig.x,twig.y,1+size*.015,1+size*.01,white,.7);
       }
     }
     a=b;
   }
 }
}
#include "wildlife.h"
// Snø langs skinnesteget. Finn meter langs banen ved å skjære
// kamerastrålen med skinnesiden. Begge skinnene har egne synlighetsmasker.
float railNoise(float u,float v,int count,unsigned seed){
    float a=(u+960.f)*(count/480.f),b=v+32;
    int x=int(a),y=int(b);
    float p=a-x,q=b-y;
    p=p*p*(3-2*p);q=q*q*(3-2*q);
    auto value=[&](int i,int j){
        unsigned h=unsigned(i%count)*0x9e3779b9u+unsigned(j)*0x85ebca6bu+seed;
        h=(h^(h>>16))*0x7feb352du;
        h=(h^(h>>15))*0x846ca68bu;
        return (h^(h>>16))*(1.f/4294967296.f);
    };
    return (1-q)*((1-p)*value(x,y)+p*value(x+1,y))
            +q*((1-p)*value(x,y+1)+p*value(x+1,y+1));
}
Color railSnow(Color c,int i){
    float q=((i%W+.5f)/W-.5f)/1.13f;
    float forward=.8906607f-.4546685f*q,side=.4546685f+.8906607f*q;
    if(side<.18f)return c;
    int rail=railCoverage[i][1]>railCoverage[i][0];
    float y=rail? .75f:-.75f;
    float d=(15-y-.0375f)/side;
    for(int n=0;n<2;n++)d=(15-y-.0375f-curve(d*forward-18))/side;
    float x=d*forward-18;
    float z=2.68f-(i/W+.5f-lift-.268f*W)*d/(1.13f*W)
            +y*(.05f/1.5f)*cosf(wave*(x-travel));
    float h=sat((-z-.014f)/.084f);
    unsigned seed=rail?73114:1043;
    float u=x-travel;
    float patches=railNoise(u,h*.52f,128,seed);
    float layer=railNoise(u,h*1.3f,480,seed+1);
    // Filtrer de fineste kornene i fartsretningen før de tre deleksponeringene.
    float grain=0;
    for(int n=-1;n<=1;n++)grain+=railNoise(u+.061f*n,h*3.4f,1632,seed+2)/3;
    float frost=sat(.48f*patches+.76f*layer+.86f*grain+.22f*h-.86f);
    float cover=railCoverage[i][rail]*(.94f/255.f)*frost*sat((64-x)/46);
    return mix(c,{221,229,238},cover);
}
void landscape(){
 backdrop();
 reflectedView();
 herd();
 for(int j=0;j<1900;j++){
   rng.seed(461+j);float x=fract(rnd()+travel/480)*480-14,y=-5-rnd()*76,h=.75+rnd()*2.68;
   bush(x,y,h,-.91,(.24+.28*(76+y)/76)*sat((110-x)/24));
 }
 distantTrack();
 wire();
 for(int i=0;i<N;i++){
   auto p=train+4*i;
   if(!p[3])continue;
   Color c{float(p[0]),float(p[1]),float(p[2])};
   if(glazing[i]>10)c=reflectGlass(c,i);
   if(railCoverage[i][0]||railCoverage[i][1])c=railSnow(c,i);
   frame[i]=frame[i]*(1-p[3]/255.f)+c;
 }
 collector();
 drifts();
 // Røde brøytestikker gir målestokk ved snøkanten.
 for(int j=0;j<20;j++){
   float x=fract((travel+18+j*24.f)/480)*480-10;
   auto P=[&](float z){return onTrack(x,3.28f+.043f*z,z);};
   float a=sat((104-x)/46);
   line(P(-.21),P(.85),.023,{169,72,45},.83*a);
   line(P(.63),P(.74),.024,white,.95*a);
   line(P(.85),P(.87),.027,white,.93*a);
 }
 for(int j=0;j<240;j++){
   rng.seed(361+j);float x=fract(rnd()+travel/480)*480-10;
   bush(x,3+rnd()*4,.17+rnd()*.67,-.21,.67*sat((110-x)/24));
 }
}
// Koordinater på frontvogna, med samme dreiepunkt som i train.py.
Point cabPoint(float x,float y,float z){
 constexpr float a=6.18f,b=24.01f,mid=(a+b)/2;
 float yaw=atan2f(curve(b)-curve(a),b-a);
 float roll=-.0598f*cosf(.0130899694f*(mid-travel));
 float lateral=y*cosf(roll)-(z-1.04f)*sinf(roll);
 return proj(mid+(x-mid)*cosf(yaw)-lateral*sinf(yaw),
             .5f*(curve(a)+curve(b))+(x-mid)*sinf(yaw)+lateral*cosf(yaw),
             1.04f+y*sinf(roll)+(z-1.04f)*cosf(roll));
}
#include "accretion.h"
void wiper(float t){
 // Parallellarmene holder bladet langs høyderetningen i frontruten.
 float angle=.654f*cosf(6.2831853f*sat((t*frames-294.f)/86.f));
 float y=1.017f*sinf(angle),z=2.886f+1.017f*cosf(angle)/1.73f;
 auto point=[](float y,float z,float d){
    float x=z<2.98f?1.295f+1.474f*(z-2.98f):1.295f+1.382f*(z-2.98f);
    return cabPoint(x+.089f*y*y-d,y,z);
 };
 Color black{12,20,31};
 for(float side:{-.052f,.052f}){
    auto lo=point(side,2.886f,.12f),hi=point(y+side,z,.134f);
    line(lo,hi,.014f,black,.95f);
    spot(lo.x,lo.y,lo.z*.033f,lo.z*.031f,black,.96f);
    line(point(side,2.886f,.137f),point(y+side,z,.15f),.005f,{85,96,110},.42f);
 }
 line(point(y-.064f,z,.134f),point(y+.064f,z,.134f),.022f,black,.94f);
 line(point(y,z-.218f,.083f),point(y,z+.218f,.083f),.016f,black,.98f);
 line(point(y,z-.156f,.089f),point(y,z,.14f),.01f,black,.84f);
 line(point(y,z+.156f,.089f),point(y,z,.14f),.01f,black,.84f);
}
void weather(float t){
 rng.seed(71);
 // Powder from the plough, then a longer, more diffuse bogie wake
 for(int k=0;k<5400;k++){
   float u=fract(rnd()+t*(k%4?10:44));
   float length=k%4?48:4.8;
   float x=u*length,y=1.42+(.4+rnd()*2.86)*sqrtf(u);
   float z=.06+(.19+1.57*rnd()*rnd())*sin(u*2.98)+.11*sin(8*u+k);
   auto p=onTrack(x,y,z);
   float r=(.08+.42*rnd())*p.z*(.43+u);
   spot(p.x,p.y,2.3*r,r,mix(ice,white,rnd()),.035*sin(3.14159*u));
 }
 for(int k=0;k<2700;k++){
   float u=fract(rnd()+t*(15+k%10));
   auto p=proj(u*23,1.42+sqrtf(u)*4.7*rnd(),.05+sin(u*3.13)*rnd()*1.87);
   float r=p.z*(.002+.014*rnd());
   spot(p.x,p.y,.9+5*r,.8+r,white,.53*sin(3.14*u));
 }
 // 3D spindrift between the tracking camera and the train
 for(int j=0;j<2800;j++){
   float x=fract(rnd()+t*(j%3+11))*40-14;
   float y=1.8+rnd()*7.5,z=fract(rnd()-t)*9-1;
   auto p=proj(x,y,z);
   float r=(lift?.54:.73)+p.z*(.001+rnd()*.005);
   spot(p.x,p.y,r*4.2,r,white,.16+rnd()*.61);
 }
 // Følg ytterlyktene gjennom krengingen med samme boggipunkter som i Blender.
 for(float side:{-1.f,1.f}){
   auto p=cabPoint(.21f,.8f*side,1.888f);
   float strength=side<0?.48f:1.f;
   spot(p.x,p.y,106*scale,84*scale,gold,.075f*strength,true);
   spot(p.x,p.y,27*scale,23*scale,gold,.22f*strength,true);
   spot(p.x,p.y,82*scale,3*scale,gold,.14f*strength,true);
 }
 
}
int main(int argc,char**argv){
 readFile("drifts.raw",snowfield,sizeof(snowfield));
 readFile("ridge.raw",ridge,sizeof(ridge));
 readFile(lift?"sky-portrait.raw":"sky.raw",sky,3*N);
 int first=argc>1?atoi(argv[1]):0,last=argc>2?atoi(argv[2]):first+1;
 for(int k=first;k<last;k++){
    poseAt(k%frames);
    int samples=argc>3?atoi(argv[3]):1;
    fill_n(accum,N,Color{});
    for(int j=0;j<samples;j++){
    float t=(k%frames+.56f*j/samples)/frames;
    travel=t*480;
    landscape();accretion(t);wiper(t);weather(t);
    for(int i=0;i<N;i++)accum[i]=accum[i]+frame[i]*(1.f/samples);
    }
    rng.seed(98);
    for(int i=0;i<N;i++){
      float g=(rnd()+rnd()-1)*4;
      int j=i*3;
      for(float v:{accum[i].r,accum[i].g,accum[i].b})out[j++]=clamp(v+g,0.f,255.f);
    }
    fwrite(out,1,3*N,stdout);
 }
}
