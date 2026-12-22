// src/components/reels/YouTubeReel.tsx — plays a TV news video (YouTube) full screen with its own sound, for Stromreels.
// The YouTube player runs inside a WebView; our own buttons sit on top (touches never reach YouTube's controls).
// If the video can't play here (removed, or the channel blocks other apps), onFail is called and the reel shows the picture.
import React, { forwardRef, useImperativeHandle, useMemo, useRef, useState } from "react";
import { View, Image, ActivityIndicator } from "react-native";
import { WebView } from "react-native-webview";

export type YouTubeReelHandle = { toggle: () => void };

const html = (id: string) => `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}#p{position:absolute;top:0;left:0;width:100%;height:100%}</style>
</head><body><div id="p"></div>
<script>
var player, wantPlay = true;
function send(m){ try { window.ReactNativeWebView.postMessage(JSON.stringify(m)); } catch(e){} }
window.__play = function(){ wantPlay = true; if (player && player.playVideo) player.playVideo(); };
window.__pause = function(){ wantPlay = false; if (player && player.pauseVideo) player.pauseVideo(); };
function onYouTubeIframeAPIReady(){
  player = new YT.Player('p', {
    videoId: '${id}', width: '100%', height: '100%',
    playerVars: { autoplay: 1, controls: 0, playsinline: 1, rel: 0, modestbranding: 1, fs: 0, iv_load_policy: 3, disablekb: 1, loop: 1, playlist: '${id}', origin: 'https://strompulse.com' },
    events: {
      onReady: function(e){ try { e.target.unMute(); e.target.setVolume(100); } catch(x){} if (wantPlay) e.target.playVideo(); send({ t: 'ready' }); },
      onStateChange: function(e){
        send({ t: 'state', s: e.data });
        if (e.data === 0) { e.target.seekTo(0); if (wantPlay) e.target.playVideo(); }
      },
      onError: function(e){ send({ t: 'error', c: e.data }); }
    }
  });
  setInterval(function(){
    if (player && player.getCurrentTime) send({ t: 'time', c: player.getCurrentTime(), d: player.getDuration() });
  }, 400);
}
setTimeout(function(){ if (!player) send({ t: 'error', c: 'load' }); }, 15000);
</script>
<script src="https://www.youtube.com/iframe_api"></script>
</body></html>`;

type Props = {
  videoId: string;
  thumb?: string | null;
  playing: boolean;
  height: number;
  onFail: () => void;
  onPausedChange?: (paused: boolean) => void;
};

const YouTubeReel = forwardRef<YouTubeReelHandle, Props>(({ videoId, thumb, playing, height, onFail, onPausedChange }, ref) => {
  const web = useRef<WebView<{}>>(null);
  const [started, setStarted] = useState(false);
  const [progress, setProgress] = useState(0);
  const userPaused = useRef(false);
  const source = useMemo(() => ({ html: html(videoId), baseUrl: "https://strompulse.com" }), [videoId]);

  const run = (js: string) => web.current?.injectJavaScript(`${js};true;`);
  React.useEffect(() => {
    if (playing && !userPaused.current) run("window.__play && window.__play()");
    else run("window.__pause && window.__pause()");
  }, [playing]);

  useImperativeHandle(ref, () => ({
    toggle: () => {
      userPaused.current = !userPaused.current;
      onPausedChange?.(userPaused.current);
      run(userPaused.current ? "window.__pause && window.__pause()" : "window.__play && window.__play()");
    },
  }));

  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, height, backgroundColor: "#000" }} pointerEvents="none">
      <WebView<{}>
        ref={web}
        source={source}
        originWhitelist={["*"]}
        style={{ flex: 1, backgroundColor: "#000" }}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo={false}
        scrollEnabled={false}
        bounces={false}
        setSupportMultipleWindows={false}
        onMessage={(e: any) => {
          try {
            const m = JSON.parse(e.nativeEvent.data);
            if (m.t === "error") onFail();
            if (m.t === "state" && m.s === 1) setStarted(true);
            if (m.t === "time" && m.d > 0) setProgress(Math.min(1, m.c / m.d));
          } catch {}
        }}
        onError={onFail}
        onHttpError={(e: any) => { if (e.nativeEvent.statusCode >= 400 && /youtube\.com\/iframe_api/.test(e.nativeEvent.url || "")) onFail(); }}
      />
      {/* The picture shows until the video really plays, so there's never a black or YouTube-loading screen */}
      {!started && (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, height, justifyContent: "center", alignItems: "center", backgroundColor: "#000" }}>
          {!!thumb && <Image source={{ uri: thumb }} style={{ position: "absolute", width: "100%", height }} resizeMode="cover" />}
          <ActivityIndicator color="#FFF" />
        </View>
      )}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 2.5, backgroundColor: "rgba(255,255,255,0.25)" }}>
        <View style={{ width: `${progress * 100}%`, height: "100%", backgroundColor: "#FFF" }} />
      </View>
    </View>
  );
});

export default YouTubeReel;
