import json, urllib.request, sys
URL='https://api.entur.io/journey-planner/v3/graphql'
def q(query, var):
    req=urllib.request.Request(URL, data=json.dumps({'query':query,'variables':var}).encode(), headers={'Content-Type':'application/json','ET-Client-Name':'dovreekspressen-sim'})
    return json.load(urllib.request.urlopen(req, timeout=60))
DAY=sys.argv[1]
STOPS={'Hamar':'NSR:StopPlace:60045','Lillehammer':'NSR:StopPlace:420','Otta':'NSR:StopPlace:4','Dombås':'NSR:StopPlace:58816','Støren':'NSR:StopPlace:60077','Heimdal':'NSR:StopPlace:60640'}
Q='''query($id:String!,$t:DateTime!){stopPlace(id:$id){name estimatedCalls(startTime:$t,timeRange:86400,numberOfDepartures:400,arrivalDeparture:both,whiteListedModes:[rail]){serviceJourney{id line{publicCode name authority{name}} directionType passingTimes{quay{stopPlace{name latitude longitude}} arrival{time} departure{time}}}}}}'''
journeys={}
for n,i in STOPS.items():
    d=q(Q,{'id':i,'t':DAY+'T00:00:00+01:00'})
    calls=d['data']['stopPlace']['estimatedCalls']
    for c in calls:
        sj=c['serviceJourney']; journeys[sj['id']]=sj
    print(n,len(calls),file=sys.stderr)
json.dump({'day':DAY,'source':'Entur Journey Planner v3 (NeTEx-ruter for norsk kollektivtrafikk), hentet for en hverdag','journeys':list(journeys.values())},open('data/entur/dovre_'+DAY+'.json','w'),ensure_ascii=False,indent=0)
import sys; sys.exit(0)
