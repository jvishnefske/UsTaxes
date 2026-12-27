/* The service worker helper reads window.location, navigator.serviceWorker,
   fetch and process.env at call time, so each test sets those up and loads a
   fresh copy of the module. */

export {}

interface FakeWorker {
  state: string
  onstatechange: (() => void) | null
}

interface FakeRegistration {
  installing: FakeWorker | null
  onupdatefound: (() => void) | null
  unregister: jest.Mock
}

type SW = typeof import('ustaxes/serviceWorker')

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

const originalLocation = window.location
const originalEnv = { ...process.env }

let registration: FakeRegistration
let container: {
  register: jest.Mock
  ready: Promise<FakeRegistration>
  controller: unknown
}
let reload: jest.Mock
let loadListeners: Array<() => void>

const setUp = (hostname: string, publicUrl = ''): SW => {
  registration = {
    installing: null,
    onupdatefound: null,
    unregister: jest.fn(() => Promise.resolve(true))
  }
  container = {
    register: jest.fn(() => Promise.resolve(registration)),
    ready: Promise.resolve(registration),
    controller: null
  }
  Object.defineProperty(navigator, 'serviceWorker', {
    value: container,
    configurable: true
  })
  reload = jest.fn()
  Object.defineProperty(window, 'location', {
    value: {
      hostname,
      href: `https://${hostname}/`,
      origin: `https://${hostname}`,
      reload
    },
    configurable: true
  })
  process.env = {
    ...originalEnv,
    NODE_ENV: 'production',
    PUBLIC_URL: publicUrl
  }
  // Keep the page's load listeners per test instead of on the shared window.
  loadListeners = []
  jest
    .spyOn(window, 'addEventListener')
    .mockImplementation((type: string, listener: unknown) => {
      if (type === 'load') loadListeners.push(listener as () => void)
    })
  let sw: SW | undefined
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    sw = require('ustaxes/serviceWorker') as SW
  })
  if (sw === undefined) throw new Error('module did not load')
  return sw
}

const load = (): void => {
  loadListeners.forEach((listener) => listener())
}

const install = (controller: unknown): void => {
  container.controller = controller
  const worker: FakeWorker = { state: 'installing', onstatechange: null }
  registration.installing = worker
  registration.onupdatefound?.()
  worker.state = 'installed'
  worker.onstatechange?.()
}

describe('serviceWorker', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined)
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      configurable: true
    })
    process.env = originalEnv
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('registers directly on a real host and reports new and cached content', async () => {
    const sw = setUp('ustaxes.org')
    const onUpdate = jest.fn()
    const onSuccess = jest.fn()
    sw.register({ onUpdate, onSuccess })
    load()
    await flush()
    expect(container.register).toHaveBeenCalledWith('/service-worker.js')

    install({})
    expect(onUpdate).toHaveBeenCalledWith(registration)
    install(null)
    expect(onSuccess).toHaveBeenCalledWith(registration)

    registration.installing = null
    expect(() => registration.onupdatefound?.()).not.toThrow()
  })

  it('logs a failed registration', async () => {
    const sw = setUp('ustaxes.org')
    container.register.mockImplementation(() =>
      Promise.reject(new Error('denied'))
    )
    sw.register()
    load()
    await flush()
    expect(console.error).toHaveBeenCalledWith(
      'Error during service worker registration:',
      expect.any(Error)
    )
  })

  it('checks the worker script on localhost before registering it', async () => {
    const sw = setUp('localhost')
    const fetchMock = jest.fn(() =>
      Promise.resolve({
        status: 200,
        headers: { get: () => 'application/javascript' }
      })
    )
    window.fetch = fetchMock as unknown as typeof fetch
    sw.register()
    load()
    await flush()
    expect(fetchMock).toHaveBeenCalledWith('/service-worker.js', {
      headers: { 'Service-Worker': 'script' }
    })
    expect(container.register).toHaveBeenCalled()
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining('served cache-first')
    )
  })

  it('unregisters and reloads when localhost serves no worker script', async () => {
    const sw = setUp('127.0.0.1')
    window.fetch = jest.fn(() =>
      Promise.resolve({ status: 404, headers: { get: () => 'text/html' } })
    ) as unknown as typeof fetch
    sw.register()
    load()
    await flush()
    expect(registration.unregister).toHaveBeenCalled()
    expect(reload).toHaveBeenCalled()
    expect(container.register).not.toHaveBeenCalled()
  })

  it('stays in offline mode when the worker script cannot be fetched', async () => {
    const sw = setUp('[::1]')
    window.fetch = jest.fn(() =>
      Promise.reject(new Error('offline'))
    ) as unknown as typeof fetch
    sw.register()
    load()
    await flush()
    expect(console.log).toHaveBeenCalledWith(
      'No internet connection found. App is running in offline mode.'
    )
    expect(container.register).not.toHaveBeenCalled()
  })

  it('logs when the check or readiness fails on localhost', async () => {
    const sw = setUp('localhost')
    window.fetch = jest.fn(() =>
      Promise.resolve({ status: 404, headers: { get: () => null } })
    ) as unknown as typeof fetch
    registration.unregister.mockImplementation(() =>
      Promise.reject(new Error('stuck'))
    )
    container.ready = Promise.reject(new Error('never ready'))
    sw.register()
    load()
    await flush()
    expect(console.error).toHaveBeenCalledWith(
      'Error while checking the service worker:',
      expect.any(Error)
    )
    expect(console.error).toHaveBeenCalledWith(
      'Service worker did not become ready:',
      expect.any(Error)
    )
  })

  it('does nothing outside production or for another origin', async () => {
    let sw = setUp('ustaxes.org', 'https://cdn.example.com')
    sw.register()
    load()
    sw = setUp('ustaxes.org')
    process.env = { ...process.env, NODE_ENV: 'test' }
    sw.register()
    load()
    await flush()
    expect(container.register).not.toHaveBeenCalled()
  })

  it('unregisters the active worker and logs failures', async () => {
    let sw = setUp('ustaxes.org')
    sw.unregister()
    await flush()
    expect(registration.unregister).toHaveBeenCalled()

    sw = setUp('ustaxes.org')
    container.ready = Promise.reject(new Error('no worker'))
    sw.unregister()
    await flush()
    expect(console.error).toHaveBeenCalledWith('no worker')
  })
})
