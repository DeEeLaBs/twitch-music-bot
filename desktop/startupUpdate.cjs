const repository = 'DeEeLaBs/twitch-music-bot';
const releasesUrl = `https://github.com/${repository}/releases`;
const latestUrl = `https://api.github.com/repos/${repository}/releases/latest`;
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

function parseVersion(value) {
  if (typeof value !== 'string' || value.length > 100) return null;
  const match = stableVersion.exec(value);
  return match && match[0] === value ? match.slice(1, 4).map(BigInt) : null;
}

function selectUpdate(release, installedVersion, arch) {
  if (release?.draft !== false || release.prerelease !== false) return null;
  const tag = release.tag_name;
  if (typeof tag !== 'string' || !tag.startsWith('v')) return null;
  const version = tag.slice(1);
  const candidate = parseVersion(version);
  const installed = parseVersion(installedVersion);
  if (!candidate || !installed) return null;
  const difference = candidate.findIndex((part, index) => part !== installed[index]);
  if (difference < 0 || candidate[difference] < installed[difference]) return null;

  const name = `MusicBot-${version}-Windows-${arch}-Portable.zip`;
  const download = `${releasesUrl}/download/${tag}/${name}`;
  if (!Array.isArray(release.assets) || !release.assets.some(asset =>
    asset?.state === 'uploaded' && asset.name === name && asset.browser_download_url === download
  )) return null;
  return { version, download, notes: `${releasesUrl}/tag/${tag}` };
}

async function checkStartupUpdate({
  platform, arch, releaseBuild, version, window, fetchRelease = globalThis.fetch, showMessageBox, openExternal,
}) {
  if (platform !== 'win32' || !releaseBuild || !['x64', 'arm64', 'ia32'].includes(arch) || window.isDestroyed()) return;
  let update;
  try {
    const response = await fetchRelease(latestUrl, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'DeEeBot' },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return;
    update = selectUpdate(await response.json(), version, arch);
  } catch {
    return;
  }
  if (!update || window.isDestroyed()) return;
  const { response } = await showMessageBox(window, {
    type: 'info',
    title: 'DeEe Bot',
    message: 'Ein Update ist verfügbar',
    detail: `Installiert: ${version}\nVerfügbar: ${update.version}\n\nDer Download öffnet das portable ZIP im Browser.`,
    buttons: ['Download öffnen', 'Später', 'Release-Notizen'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  if (window.isDestroyed() || (response !== 0 && response !== 2)) return;
  try {
    await openExternal(response === 0 ? update.download : update.notes);
  } catch {
    if (!window.isDestroyed()) await showMessageBox(window, {
      type: 'error',
      title: 'DeEe Bot',
      message: 'Der Link konnte nicht geöffnet werden.',
      detail: `Du findest das Update auf ${update.notes}`,
    });
  }
}

module.exports = { checkStartupUpdate };
