import { describe, listProjects, readSources, writeProject } from './projects.js'
import { readFile } from './media.js'
import { createElement, Plus, CopyPlus, Trash2, Check, X, FolderOpen } from 'lucide'

const $ = (s) => document.querySelector(s)
const currentKey = 'silk-active-project'

export function workspace({ fresh, current, show, prepare, release, blocked, notice }) {
  const demo = current()
  const open = new Map([[demo.id, demo]])
  const records = new Map()
  let timer, pending
  const dialog = document.createElement('dialog')
  dialog.id = 'project-list'
  dialog.setAttribute('aria-labelledby', 'projects-title')
  document.body.append(dialog)

  function status(project, text) {
    project.status = text
    if (project === current()) {
      $('.save-state').textContent = text
      const detail = dialog.querySelector('.project-status')
      if (detail) detail.textContent = text
    }
  }
  function save(project) {
    if (project.demo || project.deleted) return
    status(project, 'Saving…')
    const task = writeProject(project)
      .then((record) => {
        if (!project.deleted) records.set(project.id, record)
        project.persisted = true
        if (task === project.saving && pending !== project) status(project, 'Saved locally')
      })
      .catch(() => {
        if (project.deleted) return
        status(project, 'Unsaved')
        records.set(project.id, describe(project))
        if (current() === project)
          notice('Browser storage unavailable or full. Export before closing this tab.')
      })
    project.saving = task
    return task
  }
  function flush() {
    clearTimeout(timer)
    const project = pending
    pending = null
    if (project) return save(project)
    return current().saving
  }
  function changed() {
    if (current().demo) return
    clearTimeout(timer)
    pending = current()
    status(pending, 'Saving…')
    timer = setTimeout(flush, 220)
  }
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush()
  })

  function activate(project) {
    open.set(project.id, project)
    try {
      localStorage.setItem(currentKey, project.id)
    } catch {}
    show(project)
  }
  function create(name) {
    const project = { ...fresh(), name }
    activate(project)
    changed()
    return project
  }
  async function hydrate(record, files) {
    const sources = files || (await readSources(record))
    const assets = []
    try {
      for (const [i, entry] of record.assets.entries()) {
        const asset = await readFile(sources[i], entry.audio)
        Object.assign(asset, entry)
        assets.push(asset)
      }
      const clips = record.clips.map(({ source, ...clip }) => ({
        ...clip,
        asset: assets.find((a) => a.id === source),
      }))
      const project = { ...fresh(), ...record, assets, clips, status: 'Saved locally', persisted: !files }
      project.audioTracks ||= []
      project.videoTrack ||= fresh().videoTrack
      assets.forEach(prepare)
      return project
    } catch (error) {
      assets.forEach(release)
      throw error
    }
  }
  async function start() {
    try {
      for (const record of await listProjects()) records.set(record.id, record)
      const last = records.get(localStorage.getItem(currentKey))
      if (last) {
        activate(await hydrate(last))
        return true
      }
    } catch {
      notice('Could not reopen the last project. Check Projects to try again.')
    }
    return false
  }
  function showProjects(newProject = false) {
    if (blocked()) return
    const active = current()
    dialog.innerHTML = `<div class="heading"><h2 id="projects-title">Projects</h2><button id="dismiss-projects" aria-label="Close projects"></button></div>
   <p>Media and edits save in this browser on this device. Clearing site data removes them.</p>
   <form class="project-name"><input id="project-name" aria-label="Project name" maxlength="64" required>
   <button id="rename-project" class="soft"></button></form>
   <div class="project-rows"></div>
   <div class="project-actions"><button id="copy-project" class="soft">Duplicate</button><button class="soft" id="create-project">New project</button></div>
   <p role="status"></p>`
    const input = $('#project-name')
    const submit = $('#rename-project')
    const info = $('#project-list [role=status]')
    const close = $('#dismiss-projects')
    close.append(createElement(X))
    close.onclick = () => dialog.close()
    const rows = $('.project-rows')
    async function run(action) {
      if (dialog.inert) return
      dialog.inert = true
      info.textContent = 'Opening…'
      try {
        await flush()
        await action()
        dialog.close()
      } catch (error) {
        info.textContent = error.message || 'Could not open this project.'
      } finally {
        dialog.inert = false
      }
    }
    dialog.oncancel = (e) => {
      if (dialog.inert) e.preventDefault()
    }
    function rename(add) {
      newProject = add
      input.value = add ? 'Untitled ' + (records.size + 1) : active.name
      submit.textContent = add ? 'Create' : active.demo ? 'Save copy' : 'Rename'
      input.select()
    }
    async function duplicate(name) {
      const copy = await hydrate(
        { ...describe(active), name, id: crypto.randomUUID() },
        active.assets.map((a) => a.file),
      )
      activate(copy)
      changed()
    }
    $('#copy-project').prepend(createElement(CopyPlus))
    $('#copy-project').onclick = () => run(() => duplicate(active.name + ' copy'))
    $('#create-project').prepend(createElement(Plus))
    $('#create-project').onclick = () => rename(true)
    $('.project-name').onsubmit = (e) => {
      e.preventDefault()
      const name = input.value.trim()
      if (!name) {
        input.focus()
        return
      }
      run(() => {
        if (newProject) return create(name)
        if (active.demo) return duplicate(name)
        active.name = name
        $('#projects span').textContent = name
        $('#projects').title = name + ' · Projects'
        changed()
      })
    }
    const all = new Map(records)
    if (!active.demo) all.set(active.id, describe(active))
    for (const record of [...all.values()].sort((a, b) => b.updated - a.updated).concat(demo)) {
      const row = document.createElement('div')
      const selected = record.id === active.id
      const button = document.createElement('button')
      button.className = 'open-project'
      button.setAttribute('aria-pressed', selected)
      const label = document.createElement('span')
      label.textContent = record.name
      const meta = document.createElement('small')
      meta.textContent = record.demo
        ? 'Sample media'
        : record.clips.length +
          (record.clips.length === 1 ? ' clip · ' : ' clips · ') +
          (record.outputs.length || 1) +
          ' export' +
          (record.outputs.length > 1 ? 's' : '')
      label.append(meta)
      if (selected && !record.demo) {
        const detail = document.createElement('small')
        detail.className = 'project-status'
        detail.textContent = active.status
        label.append(detail)
      }
      button.append(createElement(selected ? Check : FolderOpen), label)
      button.onclick = () =>
        run(async () => {
          const project = open.get(record.id) || (await hydrate(record))
          activate(project)
        })
      row.append(button)
      if (!record.demo) {
        const remove = document.createElement('button')
        remove.append(createElement(Trash2))
        remove.className = 'remove-project'
        remove.title = 'Delete ' + record.name
        remove.setAttribute('aria-label', remove.title)
        remove.onclick = () => {
          if (
            !confirm(
              'Delete “' + record.name + '” and its edits from this browser? Your original files are safe.',
            )
          )
            return
          run(async () => {
            const project = open.get(record.id)
            if (project) await project.saving
            if (!project || project.persisted)
              await writeProject({ id: record.id, assets: [], clips: [] }, true)
            if (project) {
              project.deleted = true
              for (const a of new Set(
                [project, ...project.history, ...project.future].flatMap((s) => s.assets),
              ))
                release(a)
            }
            open.delete(record.id)
            records.delete(record.id)
            if (selected) activate(demo)
          })
        }
        row.append(remove)
      }
      rows.append(row)
    }
    dialog.showModal()
    rename(newProject)
  }
  $('#projects').onclick = () => showProjects()
  $('#new-project').onclick = () => showProjects(true)
  async function copyDemo() {
    const copy = await hydrate(
      { ...describe(demo), id: crypto.randomUUID(), name: 'Demo edit' },
      demo.assets.map((a) => a.file),
    )
    activate(copy)
    changed()
  }
  return { start, changed, create, flush, copyDemo }
}
