# FrameLab

[Open FrameLab](https://mibrahim.netlify.app/framelab/) · [Build checks](https://github.com/M-Ibrahim182/FrameLab/actions)

Inspect movement one frame at a time. Drop a local video into the browser, pin a reference, and export a comparison or a short loop. No account, upload endpoint or analytics.

[![FrameLab inspecting the Night Shift demo](preview.png)](https://mibrahim.netlify.app/framelab/)

## Try the included clip

1. Press **P** to pin the current frame. Use **Shift + →** to jump ten frames. Drag the comparison slider to wipe between the frames.
2. Select **Onion skin** for the previous frame or **Trails** for up to five preceding frames. Change the opacity in the inspector.
3. Press **I**, step forward a few times, and press **O**. Space plays the selection on repeat. Reset restores the full range.
4. Export a GIF or sprite sheet. Change the sampling interval to control how many frames are included.

## Controls

| Key | Action |
| --- | --- |
| F | Toggle fullscreen on supported browsers |
| Space | Play or pause |
| ← / → | Step one frame |
| Shift + ← / → | Step ten frames |
| Home / End | Go to the first or last frame |
| I / O | Set the first or last frame of the loop |
| P | Pin the current frame for comparison |

Zoom up to 8× with + and −, drag to pan and select the magnification to reset. Exports keep the full frame.

Type a one-based frame number in the inspector or scrub the thumbnail strip. The timeline is spaced by frame index. Time labels use presentation timestamps relative to the first video frame. The displayed frame rate is an average.

## Export details

- Choose **Current frame · WebP** for a smaller, lossy image at 92% quality on supported browsers.
- **Current frame** saves a PNG at the displayed video resolution. **Inspector view** includes the active overlay or comparison wipe.
- **GIF** loops the selection at source timing, independent of preview speed. Images use up to 128 colors, a 540-pixel longest side and a minimum delay of 20 ms. GIF timing is rounded to hundredths of a second.
- **Sprite sheets** are PNGs in row-major order. The file name includes the grid and tile dimensions. Unused cells stay transparent. Tiles fit within 384 pixels per side and the sheet fits within 4096 × 4096.
- GIF and sheet exports use the original frames and sample at most 120 images per export. Both ends of the selection are inclusive.

## Compatibility and privacy

Use HTTPS or localhost in a browser with WebCodecs. Current Chromium browsers are recommended. MP4, MOV, WebM and MKV support depends on your browser and installed codecs. Playback is silent. The app reads the primary video track and indexes unique packet presentation timestamps. Clips with duplicate timestamps or unusual encoding may have a different count from other editors.

The inspector caps input at 360,000 video packets and 9 megapixels per frame. Long GOPs and large frames can make seeking slower, especially on phones. Open a shorter clip if the browser runs low on memory. Closing the tab clears the session.

All scripts, fonts and the six-second Night Shift demo are served with the site. Imported files stay in browser memory or local file handles. Nothing is sent to a conversion service.

## Run locally

The static build is in public/. Serve it with Python 3.

~~~sh
python -m http.server 8080 --bind 127.0.0.1 --directory public
~~~

Open [localhost:8080](http://localhost:8080). To develop with Node.js 22 or later, run the following from the repository root.

~~~sh
npm ci
npm test
npm run build
~~~

The entry point is src/app.js. Export sizing, range validation and time formatting live in src/core.js. Deploy the contents of public/ after rebuilding.

## Credits and licenses

FrameLab and the original Night Shift animation are MIT licensed. [Mediabunny 1.66.8](https://www.npmjs.com/package/mediabunny/v/1.66.8) provides demuxing and decoding under MPL 2.0. Its unmodified source is in the linked package. [gifenc](https://github.com/mattdesl/gifenc) is MIT licensed. Space Grotesk uses the SIL Open Font License. Third-party license texts are included in public/.
