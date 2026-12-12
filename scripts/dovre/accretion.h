// Løssnø på fronten. Faste festepunkter i vognas koordinater, med egne
// tidspunkt for avsetning og avriving. Tiden er målt i bilder ved 60 Hz.
struct Crystal {
    Point anchor;
    float release,build,size,opacity,liftSpeed,sideSpeed,drag,life;
    Color tint;
};

vector<Crystal> deposits(){
    vector<Crystal> grains;
    mt19937 source(73114);
    auto r=[&](){return source()*(1./4294967296.);};
    auto jitter=[&](){return float(r()+r()+r()-1.5);};
    // Ulike kast treffer bare deler av snøen som har festet seg.
    constexpr int gusts[]={68,157,272,334,456,594,687,755};
    for(int i=0;i<48;i++){
        bool plough=i%3==0;
        float a=plough?.34+1.15*r():.73+.82*r();
        float z=plough?.26+.19*r():.68+.26*r();
        float release=gusts[i%8]+jitter()*12;
        float build=145+285*r(),width=.045+.09*r(),height=.031+.053*r();
        float up=.12+1.65*r(),cross=1.1+2.9*r();
        // Små sammenhengende flak med uregelmessige kanter. Kjernen
        // fester seg først. Nabokorn løsner tett i tid og sprer seg i lufta.
        for(int clump=0;clump<8;clump++){
            float u=jitter(),v=jitter(),dist=hypotf(u,v);
            float start=release+5*jitter()+u*2;
            float drag=5+12*r();
            for(int k=0;k<18;k++){
                float theta=a+width*(u+.30*jitter());
                float h=z+height*(v+.35*jitter());
                if(theta>(plough?1.53:1.55)||theta<(plough?.25:.68))continue;
                if(plough?(h<.207||h>.49):(h<.638||h>.987))continue;
                // Interpoler de aktuelle delene av tverrsnittet i train.py.
                float x,w;
                if(plough){x=.19+.5*(h-.22);w=1.17-.1333*(h-.22);}
                else if(h<.69){x=.15-1.1*(h-.59);w=1.22+.5*(h-.59);}
                else if(h<.82){x=.04-.246*(h-.69);w=1.27+.308*(h-.69);}
                else{x=.008-.03077*(h-.82);w=1.31+.308*(h-.82);}
                x+=.345*(1-cosf(theta))+1.37*(1-cosf(max(0.f,theta-.5f)*1.466));
                float t=build*(1-.41f*min(1.f,dist))*(.28+.72*r());
                float bright=.21+.73*r();
                grains.push_back({{x,w*sinf(theta),h},start+1.4f*jitter(),t,
                  float(.007+.014*r()),float(.067+.159*r()),up+1.1f*jitter(),
                  cross+.63f*jitter(),drag+2*jitter(),float(.13+.17*r()),
                  mix({139,161,190},{246,248,252},bright)});
            }
        }
    }
    return grains;
}
void accretion(float phase){
    static const auto flakes=deposits();
    for(const auto &g:flakes){
        // Bruk korteste sykliske avstand med plass til hele oppbyggingen.
        float age=frames*(fract(phase-g.release/frames+.75f)-.75f);
        if(age < -g.build || age >= g.life*60)continue;
        float alpha=g.opacity*sat((age+g.build)/7);
        Point p=g.anchor;
        float streak=0;
        if(age>0){
            float t=age/60, f=t/g.life;
            // Akselerasjon bakover i luftstrømmen. Snøen slipper først
            // ut fra fronten, spres langs sidene og faller mot sporet.
            float pull=t*t/(t+.12f);
            p.x+=g.drag*pull-.55f*t;
            p.y+=g.sideSpeed*t+1.45f*pull;
            p.z+=g.liftSpeed*t-4.905f*t*t;
            alpha*=(1-f)*(1-.4f*f);
            streak=.024f*g.drag*f;
        }
        auto q=cabPoint(p.x,p.y,p.z);
        float radius=.34f+q.z*g.size;
        float length=radius+q.z*streak;
        spot(q.x,q.y,length,radius,g.tint,alpha*sqrtf(radius/length));
    }
}
