import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  extractChooseFileFile,
  isUploadCancelled,
  parseUploadResponse,
  readFileSystemSize,
  readWebFileSize,
} from './uploadShared'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('upload selection boundaries', () => {
  it('reads Android chooseFile paths from tempFiles[0].path', () => {
    expect(extractChooseFileFile({
      tempFiles: [{ path: 'file:///documents/report.pdf', size: 1024 }],
    })).toEqual({ path: 'file:///documents/report.pdf', size: 1024 })
  })

  it('rejects chooseFile results without a usable path or size', () => {
    expect(() => extractChooseFileFile({ tempFiles: [{ size: 1024 }] })).toThrow('文件路径无效')
    expect(() => extractChooseFileFile({ tempFiles: [{ path: '/tmp/a.pdf', size: -1 }] })).toThrow('文件大小无效')
  })
})

describe('upload response boundaries', () => {
  it('returns business data for a successful response', () => {
    expect(parseUploadResponse({
      statusCode: 200,
      data: JSON.stringify({ code: 0, data: { url: 'https://cdn.test/a.png' } }),
    })).toEqual({ url: 'https://cdn.test/a.png' })
  })

  it('rejects non-2xx upload responses', () => {
    expect(() => parseUploadResponse({ statusCode: 500, data: { code: 500 } })).toThrow('上传失败(500)')
  })

  it('rejects business errors and malformed responses', () => {
    expect(() => parseUploadResponse({
      statusCode: 200,
      data: { code: 401, message: 'expired' },
    })).toThrow('expired')
    expect(() => parseUploadResponse({ statusCode: 200, data: '<html>' })).toThrow('上传响应格式错误')
  })

  it('recognizes cancellation errors', () => {
    expect(isUploadCancelled({ errMsg: 'chooseFile:fail cancel' })).toBe(true)
    expect(isUploadCancelled(new Error('upload failed'))).toBe(false)
  })
})

describe('direct file size', () => {
  it('uses FileSystemManager.getFileInfo on native platforms', async () => {
    const getFileInfo = vi.fn((options: { success: (result: { size: number }) => void }) => {
      options.success({ size: 2048 })
    })
    Object.assign(uni, {
      getFileSystemManager: vi.fn(() => ({ getFileInfo })),
    })

    await expect(readFileSystemSize('file:///tmp/a.png')).resolves.toBe(2048)
    expect(getFileInfo).toHaveBeenCalledWith(expect.objectContaining({
      filePath: 'file:///tmp/a.png',
    }))
  })

  it('uses the blob size for H5 direct file paths', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      blob: vi.fn().mockResolvedValue({ size: 4096 }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(readWebFileSize('blob:http://localhost/a')).resolves.toBe(4096)
    expect(fetchMock).toHaveBeenCalledWith('blob:http://localhost/a')
  })
})
