import { beforeEach, describe, expect, it, vi } from 'vitest'
import useUpload from './useUpload'

vi.mock('@/utils/index', () => ({
  getEnvBaseUrl: () => 'https://api.example.test',
}))

vi.mock('@/http/interceptor', () => ({
  prepareHttpRequest: <T extends object>(options: T) => options,
}))

const chooseFileMock = vi.fn()
const chooseImageMock = vi.fn()
const chooseMediaMock = vi.fn()
const uploadFileMock = vi.fn()

interface ChooseResult {
  tempFiles: Array<{ path?: string, tempFilePath?: string, size: number }>
  tempFilePaths?: string[]
}

function chooseFileResult(): ChooseResult {
  return { tempFiles: [{ path: 'file:///documents/report.pdf', size: 1024 }] }
}

function selectFile(result: unknown = chooseFileResult()) {
  const options = chooseFileMock.mock.calls[0][0] as { success: (value: unknown) => void }
  options.success(result)
}

function uploadCalls(): UniApp.UploadFileOption[] {
  return uploadFileMock.mock.calls.map(([options]) => options as UniApp.UploadFileOption)
}

beforeEach(() => {
  chooseFileMock.mockReset()
  chooseImageMock.mockReset()
  chooseMediaMock.mockReset()
  uploadFileMock.mockReset()
  uploadFileMock.mockReturnValue({ onProgressUpdate: vi.fn() })
  Object.assign(uni, {
    chooseFile: chooseFileMock,
    chooseImage: chooseImageMock,
    chooseMedia: chooseMediaMock,
    uploadFile: uploadFileMock,
  })
})

describe('useUpload', () => {
  it('uses tempFiles[0].path for Android chooseFile results', () => {
    const { run, loading } = useUpload({ fileType: 'file' })

    run()
    selectFile()

    expect(uploadCalls()[0].filePath).toBe('file:///documents/report.pdf')
    expect(loading.value).toBe(true)
  })

  it('publishes successful upload data and finishes loading', () => {
    const onSuccess = vi.fn()
    const complete = vi.fn()
    const { run, loading, data } = useUpload({ fileType: 'file', success: onSuccess, complete })

    run()
    selectFile()
    const success = uploadCalls()[0].success as (result: UniApp.UploadFileSuccessCallbackResult) => void
    success({ statusCode: 200, data: { code: 0, data: { url: 'https://cdn.test/a.pdf' } } } as unknown as UniApp.UploadFileSuccessCallbackResult)

    expect(data.value).toEqual({ url: 'https://cdn.test/a.pdf' })
    expect(onSuccess).toHaveBeenCalledWith({ url: 'https://cdn.test/a.pdf' })
    expect(complete).toHaveBeenCalledOnce()
    expect(loading.value).toBe(false)
  })

  it('treats file selection cancellation as completion without an error', () => {
    const onError = vi.fn()
    const complete = vi.fn()
    const { run, error } = useUpload({ fileType: 'file', error: onError, complete })

    run()
    const fail = chooseFileMock.mock.calls[0][0].fail as (result: UniApp.GeneralCallbackResult) => void
    fail({ errMsg: 'chooseFile:fail cancel', errCode: 1101001 } as unknown as UniApp.GeneralCallbackResult)

    expect(error.value).toBeNull()
    expect(onError).not.toHaveBeenCalled()
    expect(complete).toHaveBeenCalledOnce()
    expect(uploadFileMock).not.toHaveBeenCalled()
  })

  it('blocks oversized files before uploading and completes once', () => {
    const onError = vi.fn()
    const complete = vi.fn()
    const { run, loading, error } = useUpload({ fileType: 'file', maxSize: 1, error: onError, complete })

    run()
    selectFile({ tempFiles: [{ path: '/tmp/large.pdf', size: 2 * 1024 * 1024 }] })

    expect(uploadFileMock).not.toHaveBeenCalled()
    expect(error.value?.message).toContain('文件大小不能超过')
    expect(onError).toHaveBeenCalledOnce()
    expect(complete).toHaveBeenCalledOnce()
    expect(loading.value).toBe(false)
  })

  it.each([
    [500, { code: 500, message: 'server failed' }, '上传失败(500)'],
    [200, { code: 401, message: 'expired' }, 'expired'],
    [200, '<html>', '上传响应格式错误'],
  ])('rejects upload status %s with body %j', (statusCode, data, message) => {
    const onSuccess = vi.fn()
    const onError = vi.fn()
    const complete = vi.fn()
    const { run, loading, error } = useUpload({ fileType: 'file', success: onSuccess, error: onError, complete })

    run()
    selectFile()
    const success = uploadCalls()[0].success as (result: UniApp.UploadFileSuccessCallbackResult) => void
    success({ statusCode, data } as unknown as UniApp.UploadFileSuccessCallbackResult)

    expect(onSuccess).not.toHaveBeenCalled()
    expect(error.value?.message).toBe(message)
    expect(onError).toHaveBeenCalledOnce()
    expect(complete).toHaveBeenCalledOnce()
    expect(loading.value).toBe(false)
  })

  it('treats cancellation as completion without an error callback', () => {
    const onError = vi.fn()
    const complete = vi.fn()
    const { run, loading, error } = useUpload({ fileType: 'file', error: onError, complete })

    run()
    selectFile()
    const fail = uploadCalls()[0].fail as (result: UniApp.GeneralCallbackResult) => void
    fail({ errMsg: 'uploadFile:fail cancel', errCode: 1101001 } as unknown as UniApp.GeneralCallbackResult)

    expect(error.value).toBeNull()
    expect(onError).not.toHaveBeenCalled()
    expect(complete).toHaveBeenCalledOnce()
    expect(loading.value).toBe(false)
  })

  it('resets state and completes when uni.uploadFile throws synchronously', () => {
    const onError = vi.fn()
    const complete = vi.fn()
    uploadFileMock.mockImplementation(() => {
      throw new Error('sync upload failure')
    })
    const { run, loading, error } = useUpload({ fileType: 'file', error: onError, complete })

    run()
    selectFile()

    expect(error.value?.message).toBe('sync upload failure')
    expect(onError).toHaveBeenCalledOnce()
    expect(complete).toHaveBeenCalledOnce()
    expect(loading.value).toBe(false)
  })
})
