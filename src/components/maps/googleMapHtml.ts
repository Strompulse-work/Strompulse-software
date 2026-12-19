// src/components/maps/googleMapHtml.ts — the page GoogleWebMap shows: a real Google map (Maps JavaScript API).
// The app talks to it with window.cmd([...]) and it answers with postMessage.

export interface WebMapConfig {
  apiKey: string;
  region: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
  dark: boolean;
  scroll: boolean;
  zoom: boolean;
  poi: boolean;
  minZoom?: number;
}

export const buildGoogleMapHtml = ({ apiKey, ...cfg }: WebMapConfig) => `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body,#map{margin:0;width:100%;height:100%;background:${cfg.dark ? "#1B211E" : "#E8EAE6"};-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}</style>
</head><body><div id="map"></div><script>
var CFG=${JSON.stringify(cfg)};
var map,info,shapes={},failed=false;
function post(type,data){window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({type:type},data||{})))}
function fail(reason){if(!failed){failed=true;post('fail',{reason:String(reason).slice(0,200)})}}
// Google reports a refused key here, and the exact reason only in the console
var realError=console.error;
console.error=function(){var m=[].join.call(arguments,' ');var r=/Google Maps JavaScript API error: (\\w+)/.exec(m);if(r)fail(r[1]);realError.apply(console,arguments)};
window.gm_authFailure=function(){setTimeout(function(){fail('AuthFailure')},300)};

var ICONS={
 'map-pin':'<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
 'flag':'<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
 'alert-triangle':'<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
 'plus':'<path d="M12 5v14M5 12h14"/>',
 'shield':'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
 'package':'<path d="M16.5 9.4l-9-5.19M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12"/>'
};
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return '&#'+c.charCodeAt(0)+';'})}
// Round pin, drawn as a picture: colour, white edge, icon or letter inside, name underneath
function pinIcon(p){
  var s=p.size||20,b=p.border==null?3:p.border,w=p.label?Math.max(s,160):s,h=p.label?s+20:s,cx=w/2;
  var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'">'+
    '<circle cx="'+cx+'" cy="'+s/2+'" r="'+(s/2-b/2)+'" fill="'+esc(p.color)+'" stroke="#FFF" stroke-width="'+b+'"/>';
  if(p.icon&&ICONS[p.icon]){var i=p.iconSize||s*0.45;svg+='<g transform="translate('+(cx-i/2)+' '+(s/2-i/2)+') scale('+i/24+')" fill="none" stroke="#FFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'+ICONS[p.icon]+'</g>'}
  if(p.text)svg+='<text x="'+cx+'" y="'+(s/2+5)+'" text-anchor="middle" font-family="-apple-system,Arial" font-weight="800" font-size="14" fill="#FFF">'+esc(p.text)+'</text>';
  if(p.label)svg+='<text x="'+cx+'" y="'+(s+13)+'" text-anchor="middle" font-family="-apple-system,Arial" font-weight="700" font-size="10" fill="#FFF" stroke="rgba(0,0,0,.65)" stroke-width="2.5" paint-order="stroke">'+esc(p.label)+'</text>';
  return{url:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg+'</svg>'),size:new google.maps.Size(w,h),anchor:new google.maps.Point(cx,s/2)};
}
function ll(c){return{lat:c.latitude,lng:c.longitude}}
function color(c){var m=/^rgba?\\(([^)]+)\\)$/.exec(c||'');if(!m)return[c||'#000',1];var p=m[1].split(',');return['rgb('+p.slice(0,3).join(',')+')',p[3]==null?1:+p[3]]}
function bounds(r){return{north:r.latitude+r.latitudeDelta/2,south:r.latitude-r.latitudeDelta/2,east:r.longitude+r.longitudeDelta/2,west:r.longitude-r.longitudeDelta/2}}

// Zooming off = the zoom is pinned; let go of it only while the app itself moves the map
function unlock(){if(!CFG.zoom)map.setOptions({minZoom:CFG.minZoom||null,maxZoom:null})}
function lock(){if(!CFG.zoom){var z=map.getZoom();map.setOptions({minZoom:z,maxZoom:z})}}
function fit(b,pad){unlock();map.fitBounds(b,pad||0);google.maps.event.addListenerOnce(map,'idle',lock)}

function draw(d){
  var o=shapes[d.id];
  if(d.kind==='marker'){
    var opts={position:ll(d.at),icon:pinIcon(d.pin),draggable:!!d.draggable,zIndex:d.zIndex,clickable:!!(d.title||d.press||d.draggable),optimized:false};
    if(o){o.setOptions(opts);o.d=d;return}
    opts.map=map;o=new google.maps.Marker(opts);o.d=d;
    o.addListener('click',function(){
      post('markerPress',{id:o.d.id});
      if(o.d.title){var el=document.createElement('div');el.style.cssText='font:600 13px -apple-system,Arial;color:#111';el.textContent=o.d.title;
        if(o.d.description){var s=document.createElement('div');s.style.cssText='font-weight:400;margin-top:2px';s.textContent=o.d.description;el.appendChild(s)}
        info.setContent(el);info.open({map:map,anchor:o,shouldFocus:false})}
    });
    o.addListener('dragend',function(e){post('dragEnd',{id:o.d.id,latitude:e.latLng.lat(),longitude:e.latLng.lng()})});
  }else{
    var st=color(d.stroke),opts2;
    if(d.kind==='line'){
      opts2={path:d.path.map(ll),strokeColor:st[0],strokeOpacity:d.dash?0:st[1],strokeWeight:d.width,clickable:false,
        icons:d.dash?[{icon:{path:'M 0,-1 0,1',strokeOpacity:1,strokeWeight:d.width,scale:d.dash[0]/2},offset:'0',repeat:(d.dash[0]+(d.dash[1]||d.dash[0]))+'px'}]:[]};
    }else{
      var f=color(d.fill);
      opts2={center:ll(d.at),radius:d.radius,strokeColor:st[0],strokeOpacity:d.stroke==='transparent'?0:st[1],strokeWeight:1,fillColor:f[0],fillOpacity:f[1],clickable:false};
    }
    if(o){o.setOptions(opts2);return}
    opts2.map=map;o=d.kind==='line'?new google.maps.Polyline(opts2):new google.maps.Circle(opts2);
  }
  shapes[d.id]=o;
}
var DO={
  draw:draw,
  remove:function(c){var o=shapes[c.id];if(o){if(o.d)info.close();o.setMap(null);delete shapes[c.id]}},
  region:function(c){fit(bounds(c.region))},
  camera:function(c){if(c.zoom!=null){unlock();map.setZoom(c.zoom);lock()}if(c.center)map.panTo(ll(c.center))},
  fit:function(c){var b=new google.maps.LatLngBounds();c.points.forEach(function(p){b.extend(ll(p))});fit(b,c.padding)}
};
window.cmd=function(list){if(map)list.forEach(function(c){try{DO[c.do](c)}catch(e){realError.call(console,e)}})};

window.start=function(){
  var el=document.getElementById('map');
  if(!el.clientHeight||!el.clientWidth){setTimeout(window.start,60);return}
  map=new google.maps.Map(el,{center:ll(CFG.region),zoom:12,minZoom:CFG.minZoom||null,disableDefaultUI:true,keyboardShortcuts:false,clickableIcons:CFG.poi,
    gestureHandling:CFG.scroll?'greedy':'none',disableDoubleClickZoom:!CFG.zoom,isFractionalZoomEnabled:true,tilt:0,
    colorScheme:CFG.dark?'DARK':'LIGHT',backgroundColor:CFG.dark?'#1B211E':'#E8EAE6'});
  info=new google.maps.InfoWindow();
  fit(bounds(CFG.region));
  map.addListener('click',function(e){
    info.close();var p={latitude:e.latLng.lat(),longitude:e.latLng.lng()};
    if(e.placeId){e.stop();post('poi',p)}else post('press',p);
  });
  map.addListener('dblclick',function(){post('doublePress')});
  map.addListener('dragstart',function(){post('drag')});
  map.addListener('idle',function(){var c=map.getCenter(),b=map.getBounds();if(!b)return;var s=b.toSpan();
    post('region',{latitude:c.lat(),longitude:c.lng(),latitudeDelta:s.lat(),longitudeDelta:s.lng()})});
  post('ready');
};
</script>
<script async src="https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&loading=async&callback=start" onerror="fail('Offline')"></script>
</body></html>`;
