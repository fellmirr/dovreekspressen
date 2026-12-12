// The camera follows the local tangent of a fixed sinusoidal alignment.
// World lateral coordinate at station s: -cos(k*s)/(R*k*k).
constexpr float wave=.0130899694f, invRK=1.f/(1750*wave);
float cameraYaw(){return -atanf(invRK*sinf(wave*travel));}
float ridge[2048];

// Far scenery has angular motion from the camera's heading, with negligible
// translational parallax. The sky plate has six percent overscan per side.
void backdrop(){
 float yaw=cameraYaw(),s=sin(yaw),c=cos(yaw);
 struct Ray{int col;float frac;};
 Ray rays[W];
 for(int x=0;x<W;x++){
   float q=(float(x)/W-.5f)/1.13f;
   float tex=clamp(W*(.5f+(1.13f/1.12f)*(q*c-s)/(c+q*s)),0.f,W-1.001f);
   rays[x]={int(tex),tex-int(tex)};
 }
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){
   auto [col,f]=rays[x];
   auto p=sky+3*(y*W+col);
   frame[y*W+x]={p[0]+f*(p[3]-p[0]),p[1]+f*(p[4]-p[1]),p[2]+f*(p[5]-p[2])};
 }
}

// Continue the banked track behind the Cycles geometry (last station 159.5).
// Render from far to near with distance haze, using the same profile as train.py.
void distantTrack(){
 for(int j=1400;j>=155;j--){
   float x=j;
   float visibility=expf(-.011f*(x-155)-.000105f*(x-155)*(x-155))*sat((1400-x)/250);
   float roll=-.05f/1.5f*cosf(wave*(x-travel));
   auto p=[&](float offset,float z){return onTrack(x,offset,z+roll*offset);};
   Point l=p(-1.59,-.098),r=p(1.59,-.098);
   if(r.x<0||l.x>=W)continue;
   line(l,r,.084,{211,219,231},.62*visibility);
   for(float side:{-.75f,.75f}){
     Point rail=p(side,0);
     spot(rail.x,rail.y,1.1f+.048f*rail.z,.82f+.052f*rail.z,{134,153,177},.67*visibility);
   }
 }
}

// Specular directions for the side windows. Sample distant peaks by bearing
// and the lower, fainter brush by intersection with a plane 65 m off track.
struct GlassRay{
 float elevation,gradient,treeline,thicket,strength,sky;
};
GlassRay glassRays[W];
void reflectedView(){
 float camera=cameraYaw();
 for(int col=0;col<W;col++){
   float angle=.472f+atanf((float(col)/W-.5f)/1.13f);
   float x=13.5f/tanf(angle)-18;
   float mid=x<27.85f?15.095f:x<54.2435f?41.04675f:x<80.637f?67.44025f:93.392f;
   float phase=(mid-travel)*wave;
   float heading=atanf(sinf(phase)*invRK);
   float yaw=heading-camera;
   float bearing=angle+camera+2*yaw;
   float index=clamp((bearing+.15f)*(2047.f/1.10f),0.f,2046.99f);
   int i=int(index);
   float summit=ridge[i]+(index-i)*(ridge[i+1]-ridge[i]);
   float roll=-.0598f*cosf(phase);
   float incidence=sinf(angle+yaw);
   float height=2*incidence*(.0244f+roll);
   // A shallow vertical crown brings the horizon through the centre of the pane.
   float gradient=cosf(angle-.472f)/1.13f;
   float crown=.107f*incidence*13.5f/max(.09f,sinf(angle));
   gradient*=1+crown;
   height+=.107f*incidence*.12f;
   float u=(x+63.5f/tanf(max(.06f,angle+2*yaw))-travel)*wave;
   float brush=.0018f*sinf(28*u)+.0011f*sinf(71*u)+.0005f*sinf(195*u);
   glassRays[col]={height,gradient,summit,incidence*brush,sat((129-x)/74),.5f+.29f*sinf(32*bearing)+.15f*sinf(74*bearing)};
 }
}
Color reflectGlass(Color base,int idx){
 const auto &v=glassRays[idx%W];
 float dz=(.268f-float(idx/W-lift)/W)*v.gradient;
 float h=v.elevation+dz;
 float clear=sat((h-v.treeline)*58+.5f);
 float snow=sat((h-v.treeline+.022f)*60)*sat(1-clear);
 Color reflected=mix({23,41,64},{144,176,196},clear)+Color{65,69,69}*snow;
 reflected=reflected+Color{26,28,26}*(v.sky-.5f);
 reflected=mix(reflected,{12,26,41},.4f*sat(.52f+(v.thicket-h)*170));
 return mix(base,reflected,glazing[idx]*(.335f/255)*v.strength);
}

// Sampling a fixed heightfield along each viewing ray avoids the gaps that
// appear when projecting widely spaced rows into a steep portrait foreground.
struct Drift {float h,shade;};
Drift snowfield[160][4096];
Drift driftAt(float x,float y){
 float a=x*(4096.f/480)+8192,b=clamp(y*10,0.f,158.99f);
 int i=int(a)&4095,j=int(b),k=(i+1)&4095;
 a-=int(a); b-=j;
 auto lerp=[](Drift l,Drift r,float t){return Drift{l.h+t*(r.h-l.h),l.shade+t*(r.shade-l.shade)};};
 return lerp(lerp(snowfield[j][i],snowfield[j][k],a),lerp(snowfield[j+1][i],snowfield[j+1][k],a),b);
}
void drifts(){
 const float horizon=lift+W*.268f;
 const float f=W*1.13f;
 // Project depth rows from the distant snowfield towards the lens.
 for(int i=0;i<W;i++){
    float q=(float(i)/W-.5f)/1.13f;
    float forward=.8906607f-.4546685f*q,side=.4546685f+.8906607f*q;
    int last=H;
    for(int row=int(horizon)+int(18*scale);row<H+(H-horizon)*.25;row+=2){
      float d=f*2.86f/(row-horizon);
      float x=d*forward-18,y=15-d*side;
      if(y< -11)continue;
      float lateral=y-curve(x)*sat((260-x)/120);
      if(lateral<1.52f)continue;
      Drift m=driftAt(x-travel,lateral);
      float j=horizon+(2.68f-m.h)*f/d;
      int top=int(j);
      if(top>=H&&last>=H)continue;
      float detail=sat((d-2)/14)*sat((165-d)/125);
      float shade=.49f+(m.shade-.49f)*detail;
      Color c=mix({170,190,217},{249,249,246},shade);
      c=mix(c,ice,.46f*sat(d/90));
      c=mix(c,{238,240,245},sat((d-47)/130));
      if(last==H||top<=last){
         for(int k=top;k<min(top+4,H);k++){
            auto &v=frame[k*W+i];
            v=mix(v,c,sat((k-j+.9f)*.59f));
         }
      }else{
         for(int k=last+1;k<=min(H-1,top);k++){
            auto &v=frame[k*W+i];
            v=mix(v,c,sat((lateral-1.51f)*2.2f));
         }
      }
      last=min(top,H);
    }
 }
}
