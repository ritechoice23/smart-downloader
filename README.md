# Smart Downloader

Smart Downloader adds a download icon to video thumbnails in the YouTube home feed, search results, channel pages, and recommendations. It also adds a **Download** button on watch pages and Shorts. Either control opens a quality picker with **Best available** selected. Choose a listed resolution or keep the default and select **Save MP4**.

Progress appears on the YouTube page and in the toolbar popup. The popup shows the saved path or error details and retains the latest result. Downloads continue while the popup is closed.

## Install on Windows

1. Download the Windows ZIP from [↗](https://github.com/ritechoice23/smart-downloader/releases/latest) **GitHub Releases** and extract it to a folder you can keep. You need desktop Chrome 127+, Node.js 22+, and FFmpeg. If Node.js or FFmpeg is missing, install the missing dependency with WinGet, then open a fresh PowerShell window.

   ```powershell
   winget install --id OpenJS.NodeJS.LTS --exact
   winget install --id Gyan.FFmpeg --exact
   ```

2. Open PowerShell in the extracted folder and run the helper installer. It installs for your Windows user and verifies yt-dlp against its published SHA-256 checksum.

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install-helper.ps1
   ```

3. In Chrome, open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and select the extracted `extension` folder. Pin **Smart Downloader** from the Extensions menu for easy access to progress.
4. Refresh YouTube, click a thumbnail's download icon, and choose **Save MP4**. The file saves to the `Smart Downloader` folder in your Windows Downloads directory.

## Updates and troubleshooting

To update, extract the new release over the existing project files, rerun the helper installer, click **Reload** on Smart Downloader in `chrome://extensions`, and refresh YouTube. Keep the extracted folder in place while Chrome has the extension loaded.

If the popup reports that the Windows helper is missing, run the installer under the same Windows account you use for Chrome. If you already installed yt-dlp with its default dependencies, pass `-DownloaderPath` followed by the path to its executable to reuse it. Update a Python-based yt-dlp installation with its package manager.

## How it works

Chrome starts a local helper through Native Messaging. The helper uses yt-dlp to list qualities for the selected video and FFmpeg to produce the MP4. It runs up to eight fragments in parallel for supported DASH and HLS streams and sets no bandwidth cap. Actual throughput depends on YouTube, the selected format, and the network. When video and audio arrive separately, the bar tracks the component currently downloading.

The helper runs without browser cookies, credentials, or a hosted conversion service. Separate quality selections produce separately named files.

Smart Downloader runs one download at a time and supports publicly accessible, prerecorded YouTube videos. Use it where you have the required permissions and the download is allowed.

## Development

Run `node --test` to check URL handling and format selection. With Playwright and its Chromium browser installed, run `node tests/browser.cjs --live-page` to verify the watch-page flow. Use `--thumbnail` to start the download from a thumbnail, and set `SMART_DOWNLOADER_TEST_QUALITY` to a resolution such as `360` to exercise explicit quality selection. Without `--live-page`, the browser test uses a controlled page fixture and downloads the real NASA test clip.

The source is released under the [MIT License](LICENSE). Node.js, FFmpeg, and yt-dlp are installed separately and carry their own licenses.

## References

- [↗](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) **Chrome Native Messaging**
- [↗](https://github.com/yt-dlp/yt-dlp/wiki/EJS) **yt-dlp JavaScript runtime requirements**
- [↗](https://www.youtube.com/watch?v=w4wx_3XOrns) **NASA's Apollo 11 test video**
- [↗](https://www.youtube.com/t/terms) **YouTube Terms of Service**
