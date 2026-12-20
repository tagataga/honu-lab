# Honu Lab

[Open the rehearsal room](https://honu-lab.pages.dev/) · [简体中文](../README.md) · [日本語](ja.md)

Listen to individual parts of a score or combine them as you play. Open *Canon in D*, click the second violin’s instrument icon, then press **S** on the cello to hear the two lines together.

![Honu Lab playing a string quartet](rehearsal.png)

## Practice

- Start with either example or drop in a partwise MusicXML, MXL or MIDI file.
- **S** adds a part to the solo group. **M** mutes a part. Click its name to change the instrument.
- Switch between piano roll and sheet music. Click a note to jump, use Space to play or pause, and move between bars with the arrow keys. Set a loop to rehearse a passage.
- The globe menu offers English, Japanese and Simplified Chinese. On first visit the app uses the first supported browser language, falling back to English. A manual choice is saved in browser storage for this site. Select **Use browser language** to reset it.

## Printed scores and privacy

Digital scores and PDF or image previews stay in your browser. To convert printed music, preview a PDF, PNG, JPEG or WebP file and choose **Scan score**. The hosted cloud option requires an access code. Confirming an upload sends the entire file through Cloudflare to Oracle, even when processing selected pages. Local recognition requires no access code.

Review the result against the original and download the MXL before refreshing. Repeats and ornaments may be skipped. MIDI types 0 and 1 are supported with approximate sixteenth-note quantization for display.

## Run locally

With Node.js 22 and npm, run these commands from the repository root.

```sh
npm ci
npm run build
npm start
```

Visit [the local app](http://127.0.0.1:17643/) or open `outputs/Honu-Lab.html` for offline playback. Install [Audiveris](https://audiveris.github.io/audiveris/) separately for local scans. Set `AUDIVERIS_BIN` to its executable if needed. Run `npm test` after building with Google Chrome installed.

## License

Project code is released under the [MIT + NO CLAUDE License (MITNC-1.0)](../LICENSE) (`LicenseRef-MITNC-1.0`). Third-party components and sound samples remain under their respective licenses; see [licenses/README.md](../licenses/README.md).
