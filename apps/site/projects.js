// Save source files once. Edits reference them by ID so a trim only writes
// the small project record. Changes to both stores commit atomically.
let database
const available = new Promise((resolve) => {
  try {
    const request = indexedDB.open('silk-media', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('projects', { keyPath: 'id' })
      request.result.createObjectStore('files')
    }
    request.onsuccess = () => {
      database = request.result
      resolve(true)
    }
    request.onerror = request.onblocked = () => resolve(false)
  } catch {
    resolve(false)
  }
})

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function listProjects() {
  if (!(await available)) return []
  const store = database.transaction('projects').objectStore('projects')
  return requestResult(store.getAll())
}

export function describe(project) {
  const {
    id,
    name,
    ratio,
    custom,
    selected,
    collapsed,
    audioTracks,
    videoTrack,
    zoom,
    viewDuration,
    time,
    outputs,
    outputIndex,
    loop,
  } = project
  const assets = project.assets.map((a) => {
    a.id ||= crypto.randomUUID()
    return { id: a.id, name: a.name, audio: !a.video }
  })
  const clips = project.clips.map(({ asset, ...clip }) => ({ ...clip, source: asset.id }))
  // Keep nested output settings and crop rectangles private to each copy.
  return structuredClone({
    id,
    name,
    ratio,
    custom,
    selected,
    collapsed,
    audioTracks,
    videoTrack,
    zoom,
    viewDuration,
    time,
    outputs,
    outputIndex,
    loop,
    assets,
    clips,
    updated: Date.now(),
  })
}
export async function readSources(record) {
  const files = database.transaction('files').objectStore('files')
  return Promise.all(record.assets.map((a) => requestResult(files.get([record.id, a.id]))))
}

export async function writeProject(project, remove = false) {
  if (!(await available)) throw Error('Browser storage unavailable')
  const data = describe(project)
  const sources = project.assets.slice()
  const tx = database.transaction(['projects', 'files'], 'readwrite')
  const projects = tx.objectStore('projects'),
    files = tx.objectStore('files')
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error || Error('Project change cancelled'))
  })
  const read = projects.get(data.id)
  read.onsuccess = () => {
    const previous = read.result?.assets || []
    for (const old of previous)
      if (remove || !data.assets.some((a) => a.id === old.id)) files.delete([data.id, old.id])
    if (remove) projects.delete(data.id)
    else {
      for (const source of sources)
        if (!previous.some((a) => a.id === source.id)) files.put(source.file, [data.id, source.id])
      projects.put(data)
    }
  }
  await done
  return data
}
