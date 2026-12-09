import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUpload } from './uploadFile'

vi.mock('@/http/interceptor', () => ({
  prepareHttpRequest: <T extends object>(options: T) => options,
}))

const chooseImageMock = vi.fn()
const chooseMediaMock = vi.fn()
const uploadFileMock = vi.fn()
const getFileInfoMock = vi.fn()

function selectImage(size = 1024) {
  const options = chooseImageMock.mock.calls[0][0] as { success: (result: unknown) => void }
  options.success({
    tempFilePaths: ['file:///tmp/image.png'],
    tempFiles: [{ size }],
  })
}

function uploadCalls(): UniApp.UploadFileOption[] {
  return uploadFileMock.mock.calls.map(([options]) => options as UniApp.UploadFileOption)
}

beforeEach(() => {
  chooseImageMock.mockReset()
  chooseMediaMock.mockReset()
  uploadFileMock.mockReset()
  getFileInfoMock.mockReset()
  uploadFileMock.mockReturnValue({ onProgressUpdate: vi.fn() })
  Object.assign(uni, {
    chooseImage: chooseImageMock,
    chooseMedia: chooseMediaMock,
    uploadFile: uploadFileMock,
    getFileSystemManager: vi.fn(() => ({ getFileInfo: getFileInfoMock })),
  })
})

describe('useUpload utility', () => {
  it('publishes successful upload data and finishes loading', () => {
    const onSuccess = vi.fn()
    const complete = vi.fn()
    const { run, loading, data } = useUpload('/upload', {}, { onSuccess, onComplete: complete })

    void run()
    selectImage()
    const success = uploadCalls()[0].success as (result: UniApp.UploadFileSuccessCallbackResult) => void
    success({ statusCode: 200, data: { code: 0, data: { url: 'https://cdn.test/a.png' } } } as unknown as UniApp.UploadFileSuccessCallbackResult)

    expect(data.value).toEqual({ url: 'https://cdn.test/a.png' })
    expect(onSuccess).toHaveBeenCalledWith({ url: 'https://cdn.test/a.png' })
    expect(complete).toHaveBeenCalledOnce()
    expect(loading.value).toBe(false)
  })

  it('checks non-WeChat chooseImage size before uploading', () => {
    const onError = vi.fn()
    const complete = vi.fn()
    const { run, loading, error } = useUpload('/upload', {}, { maxSize: 1, onError, onComplete: complete })

    void run()
    selectImage(2 * 1024 * 1024)

    expect(uploadFileMock).not.toHaveBeenCalled()
    expect(error.value).toBe(true)
    expect(onError).toHaveBeenCalledOnce()
    expect(complete).toHaveBeenCalledOnce()
    expect(loading.value).toBe(false)
  })

  it('reads direct file size through FileSystemManager before uploading', async () => {
    getFileInfoMock.mockImplementation((options: { success: (result: { size: number }) => void }) => {
      options.success({ size: 2 * 1024 * 1024 })
    })
    const complete = vi.fn()
    const { run, loading, error } = useUpload('/upload', {}, { maxSize: 1, onComplete: complete }, 'file:///tmp/large.png')

    await run()

    expect(getFileInfoMock).toHaveBeenCalledWith(expect.objectContaining({ filePath: 'file:///tmp/large.png' }))
    expect(uploadFileMock).not.toHaveBeenCalled()
    expect(error.value).toBe(true)
    expect(complete).toHaveBeenCalledOnce()
    expect(loading.value).toBe(false)
  })

  it('uploads a direct file after a valid size check', async () => {
    getFileInfoMock.mockImplementation((options: { success: (result: { size: number }) => void }) => {
      options.success({ size: 1024 })
    })
    const { run, loading } = useUpload('/upload', {}, {}, 'file:///tmp/image.png')

    await run()

    expect(uploadCalls()[0].filePath).toBe('file:///tmp/image.png')
    expect(loading.value).toBe(true)
  })

  it.each([
    [503, { code: 503, message: 'unavailable' }],
    [200, { code: 400, message: 'business failed' }],
    [200, 'not-json'],
  ])('marks upload status %s as an error', (statusCode, data) => {
    const onSuccess = vi.fn()
    const onError = vi.fn()
    const complete = vi.fn()
    const { run, loading, error, data: response } = useUpload('/upload', {}, { onSuccess, onError, onComplete: complete })

    void run()
    selectImage()
    const success = uploadCalls()[0].success as (result: UniApp.UploadFileSuccessCallbackResult) => void
    success({ statusCode, data } as unknown as UniApp.UploadFileSuccessCallbackResult)

    expect(onSuccess).not.toHaveBeenCalled()
    expect(response.value).toBeUndefined()
    expect(error.value).toBe(true)
    expect(onError).toHaveBeenCalledOnce()
    expect(complete).toHaveBeenCalledOnce()
    expect(loading.value).toBe(false)
  })

  it('does not report cancellation as an error', () => {
    const onError = vi.fn()
    const complete = vi.fn()
    const { run, loading, error } = useUpload('/upload', {}, { onError, onComplete: complete })

    void run()
    selectImage()
    const fail = uploadCalls()[0].fail as (result: UniApp.GeneralCallbackResult) => void
    fail({ errMsg: 'uploadFile:fail cancel', errCode: 1101001 } as unknown as UniApp.GeneralCallbackResult)

    expect(error.value).toBe(false)
    expect(onError).not.toHaveBeenCalled()
    expect(complete).toHaveBeenCalledOnce()
    expect(loading.value).toBe(false)
  })

  it('resets loading and completes on synchronous upload exceptions', () => {
    uploadFileMock.mockImplementation(() => {
      throw new Error('sync failure')
    })
    const onError = vi.fn()
    const complete = vi.fn()
    const { run, loading, error } = useUpload('/upload', {}, { onError, onComplete: complete })

    void run()
    selectImage()

    expect(error.value).toBe(true)
    expect(onError).toHaveBeenCalledOnce()
    expect(complete).toHaveBeenCalledOnce()
    expect(loading.value).toBe(false)
  })
})
