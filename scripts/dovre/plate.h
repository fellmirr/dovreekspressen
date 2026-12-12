// Premultiplied RGBA and two flow fields for each pair of Cycles passes.
struct RGBA {
 float r,g,b,a;
 RGBA operator*(float f)const{return {r*f,g*f,b*f,a*f};}
 RGBA operator+(RGBA q)const{return {r+q.r,g+q.g,b+q.b,a+q.a};}
};
constexpr int pixels=1920*960;
unsigned char poses[2][4*pixels];
float flow[pixels];
unsigned char masks[2][pixels][3],glazing[N],railCoverage[N][2];
void readFile(const char*name,void*data,size_t bytes){
 auto file=fopen(name,"rb");
 if(!file||fread(data,1,bytes,file)!=bytes){perror(name);exit(1);}
 fclose(file);
}
RGBA bilinear(int side,float x,float y){
 x=clamp(x,0.f,1918.999f);y=clamp(y,0.f,958.999f);
 int u=int(x),v=int(y);
 float a=x-u,b=y-v;
 auto pixel=[&](int id){
   auto p=poses[side]+4*id;
   return RGBA{float(p[0]),float(p[1]),float(p[2]),float(p[3])};
 };
 int i=v*1920+u;
 return (pixel(i)*(1-a)+pixel(i+1)*a)*(1-b)+(pixel(i+1920)*(1-a)+pixel(i+1920+1)*a)*b;
}
void poseAt(int k){
 static int previous=-1;
 int id=k/20;
 if(previous!=id){
   char name[80];
   for(int j=0;j<2;j++){
     snprintf(name,sizeof(name),"turns/%02d.raw",(id+j)%40);
     readFile(name,poses[j],4*pixels);
     snprintf(name,sizeof(name),"turns/%02d.mask",(id+j)%40);
     readFile(name,masks[j],sizeof(masks[j]));
   }
   snprintf(name,sizeof(name),"turns/%02d.flow",id);
   readFile(name,flow,sizeof(flow));
   previous=id;
 }
 float f=(k%20)/20.f;
 for(int row=int(280*scale);row<int(960*scale);row++)for(int col=0;col<W;col++){
   int x=col/scale,y=row/scale;
   int dst=(row+lift)*W+col;
   float sx=(col+.5f)/scale-.5f,sy=(row+.5f)/scale-.5f;
   auto v=flow+4*((y/2)*960+x/2);
   auto p=bilinear(0,sx-f*v[0],sy-f*v[1])*(1-f)+bilinear(1,sx-(1-f)*v[2],sy-(1-f)*v[3])*f;
   auto mask=[&](int side,float u,float v){
     int j=clamp(int(u+.5f),0,1919),l=clamp(int(v+.5f),0,959);
     return masks[side][l*1920+j];
   };
   auto a=mask(0,x-f*v[0],y-f*v[1]);
   auto b=mask(1,x-(1-f)*v[2],y-(1-f)*v[3]);
   glazing[dst]=(1-f)*a[0]+f*b[0];
   for(int rail=0;rail<2;rail++)
      railCoverage[dst][rail]=(1-f)*a[rail+1]+f*b[rail+1];
   auto c=train+4*dst;
   c[0]=p.r;c[1]=p.g;c[2]=p.b;c[3]=p.a;
 }
}
