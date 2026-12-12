// Project the same rolling shelf beneath the animals and the surrounding scrub.
float shelf(float u,float y){
 return 4.2f+.48f*cos(u*.102f)+.24f*sin(u*.257f)+.06f*sin(u*1.05f)-.095f*(y+140);
}
void herd(){
 float x=fract((travel+140)/480.f)*480-12;
 float y=-140;
 if(x>298||x<8)return;
 float fade=sat((251-x)/55)*sat((x-23)/50);
 // A wind-scoured, snow-covered rise. Its crest and shadow move with the herd.
 for(int j=0;j<15;j++){
   float v=y-10+j*1.04f;
   for(int i=int(1050*scale);i<W;i++){
      float q=(float(i)/W-.5f)/1.13f;
      float u=(15-v)*(.890661f-.454669f*q)/(.454669f+.890661f*q)-18-x;
      if(abs(u)>87)continue;
      float h=shelf(u,v);
      Point p=proj(x+u,v,h);
      float intensity=sat((87-abs(u))*.028)*sat((i-1050*scale)/(110.f*scale))*sat((298-x)/65)*sat((x-8)/52);
      float shadow=sat(.42+.29*sin(u*.145f)+.2*cos(j*.4+u*.39));
      Color snow=mix({255,243,219},{175,194,220},shadow);
      for(int l=0;l<8;l++){
         int k=int(p.y)+l;
         auto &px=frame[k*W+i];
         px=mix(px,snow,intensity*.52f*sat((k-p.y+1)*.65f)*sat((15-j)*.2f));
      }
   }
 }
 if(fade<.001)return;
 for(int j=0;j<125;j++){
    float u=57*sin(j*79.71),v=y-7+6*cos(j*7.21);
    auto p=proj(x+u,v,shelf(u,v));
    float r=(.19+.15*sin(j*13.45))*p.z;
    spot(p.x,p.y,r*1.9,r,{91,97,110},.64*fade);
    spot(p.x,p.y-r*.56,r*1.7,r*.49,white,.76*fade);
 }
 auto ox=[&](float dx,float dy,float size,float turn,float facing,float seed){
    float z=shelf(dx,y+dy)-.095f;
    auto point=[&](float u,float v,float h){
      return proj(x+dx+size*facing*(u*cos(turn)-v*sin(turn)),
                  y+dy+size*facing*(u*sin(turn)+v*cos(turn)),z+h*size);
    };
    Point p=point(0,0,0);
    float scale=p.z*size;
    if(p.x<-40||p.x>W+40)return;
    auto body=[&](float u,float v,float h,float w,float r,Color c,float opacity){
      auto m=point(u,v,h);
      float rx=w*scale,ry=r*scale;
      for(int j=max(0,int(m.y-ry-1));j<=min(H-1,int(m.y+ry+1));j++){
        for(int i=max(0,int(m.x-rx-1));i<=min(W-1,int(m.x+rx+1));i++){
           float a=(i-m.x)/rx,b=(j-m.y)/ry;
           float d=sqrt(a*a+b*b);
           float alpha=sat(.5f+(1-d)*min(rx,ry))*opacity*fade;
           Color light=mix(c,{245,206,153},sat(-b-.62f)*.96);
           auto &f=frame[j*W+i];
           f=mix(f,light,alpha);
        }
      }
    };
    Color shade{94,91,99},saddle{133,117,104},horn{226,206,171};
    spot(p.x-scale*.85,p.y+1,scale*2.55,scale*.265,{95,119,146},.64*fade);
    spot(p.x,p.y,scale*1.1,scale*.17,{65,83,101},.7*fade);
    for(float u:{-.59f,.53f})for(float v:{-.23f,.23f}){
       float foot=u+v*.56;
       line(point(u,v,.59),point(foot,v,.015),.071*size,shade,.68*fade);
    }
    body(-.15,0,.91,.94,.62,saddle,.76);
    body(.42,0,1.03,.62,.65,shade,.91);
    body(-.23,0,.78,.91,.53,shade,.75);
    for(int j=0;j<25;j++){
       float u=-1+j*.075;
       float h=.26+.16*abs(sin(j*1.82+seed));
       line(point(u,.05,.83),point(u-.05,.04,h),.037*size,shade,.53*fade);
    }
    spot(p.x,p.y+scale*.086,scale*1.42,scale*.148,ice,.94*fade);
    float nod=.045f*sin(6.283185f*travel/480+seed);
    body(.97,0,.89+nod,.44,.44,shade,.95);
    body(1.19,0,.57+nod,.255,.297,shade,.98);
    for(float side:{-.28f,.28f}){
       auto base=point(1.03,side,1.19+nod),low=point(1.09,side*1.54,.89+nod);
       line(base,low,.042*size,horn,.89*fade);
       line(low,point(1.27,side*1.84,1.04+nod),.028*size,horn,.89*fade);
    }
 };
 ox(-4.5,-3.4,.94,.68,1,2);
 ox(2.5,1.7,.78,.49,-1,3);
 ox(6.8,2.7,1.03,.93,-1,1);
}
