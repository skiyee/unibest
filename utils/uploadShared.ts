import type { CustomRequestOptions } from '@/http/types'
import { prepareHttpRequest } from '@/http/interceptor'
import { isRecord, parseResponseEnvelope } from '@/http/response'
import { isSuccessResultCode } from '@/http/tools/enum'

export interface SelectedUploadFile {
  path: string
  size: number
}

export class UploadError extends Error {
  constructor(
    message: string,
    public readonly kind: 'http' | 'business' | 'invalid' | 'network' | 'unsupported' = 'network',
    public readonly statusCode?: number,
    public readonly code?: number,
  ) {
    super(message)
    this.name = 'UploadError'
  }
}

export function toUploadError(value: unknown, fallback = '上传失败'): Error {
  if (value instanceof Error) {
    return value
  }
  if (isRecord(value) && typeof value.errMsg === 'string' && value.errMsg) {
    return new UploadError(value.errMsg)
  }
  if (typeof value === 'string' && value) {
    return new UploadError(value)
  }
  return new UploadError(fallback)
}

export function isUploadCancelled(value: unknown): boolean {
  if (isRecord(value) && value.errCode === 1101001) {
    return true
  }
  const error = toUploadError(value)
  return /cancel|取消/i.test(error.message)
}

function firstTempFile(result: unknown): Record<string, unknown> {
  if (!isRecord(result) || !Array.isArray(result.tempFiles)) {
    throw new UploadError('文件选择结果格式错误', 'invalid')
  }
  const file = result.tempFiles[0]
  if (!isRecord(file)) {
    throw new UploadError('未选择到文件', 'invalid')
  }
  return file
}

function validateSelectedFile(path: unknown, size: unknown): SelectedUploadFile {
  if (typeof path !== 'string' || !path) {
    throw new UploadError('文件路径无效', 'invalid')
  }
  if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) {
    throw new UploadError('文件大小无效', 'invalid')
  }
  return { path, size }
}

/** MP-WEIXIN chooseMedia result. */
export function extractChooseMediaFile(result: unknown): SelectedUploadFile {
  const file = firstTempFile(result)
  return validateSelectedFile(file.tempFilePath, file.size)
}

/** Non-WeChat chooseImage result. */
export function extractChooseImageFile(result: unknown): SelectedUploadFile {
  if (!isRecord(result) || !Array.isArray(result.tempFilePaths)) {
    throw new UploadError('图片选择结果格式错误', 'invalid')
  }
  const file = firstTempFile(result)
  return validateSelectedFile(result.tempFilePaths[0], file.size)
}

/**
 * chooseFile result. Android does not provide tempFilePaths; tempFiles[0].path
 * is the supported cross-platform field.
 */
export function extractChooseFileFile(result: unknown): SelectedUploadFile {
  const file = firstTempFile(result)
  return validateSelectedFile(file.path, file.size)
}

export function parseUploadResponse(result: { statusCode?: unknown, data?: unknown }): unknown {
  if (typeof result.statusCode !== 'number') {
    throw new UploadError('上传响应缺少状态码', 'invalid')
  }
  if (result.statusCode < 200 || result.statusCode >= 300) {
    throw new UploadError(`上传失败(${result.statusCode})`, 'http', result.statusCode)
  }

  const response = parseResponseEnvelope(result.data)
  if (!response) {
    throw new UploadError('上传响应格式错误', 'invalid', result.statusCode)
  }
  if (!isSuccessResultCode(response.code)) {
    throw new UploadError(
      response.message || response.msg || `上传失败(${response.code})`,
      'business',
      result.statusCode,
      response.code,
    )
  }
  return response.data
}

export function readFileSystemSize(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    try {
      uni.getFileSystemManager().getFileInfo({
        filePath,
        success: (result) => {
          if (typeof result.size === 'number' && Number.isFinite(result.size) && result.size >= 0) {
            resolve(result.size)
          }
          else {
            reject(new UploadError('读取到的文件大小无效', 'invalid'))
          }
        },
        fail: error => reject(toUploadError(error, '读取文件大小失败')),
      })
    }
    catch (error) {
      reject(toUploadError(error, '读取文件大小失败'))
    }
  })
}

export async function readWebFileSize(filePath: string): Promise<number> {
  const response = await fetch(filePath)
  if (!response.ok) {
    throw new UploadError(`读取文件失败(${response.status})`, 'http', response.status)
  }
  const blob = await response.blob()
  return blob.size
}

/** Read a direct local file size with an API supported by the target platform. */
export function readLocalFileSize(filePath: string): Promise<number> {
  // #ifdef APP
  return readFileSystemSize(filePath)
  // #endif
  // #ifdef MP
  return readFileSystemSize(filePath)
  // #endif
  // #ifdef H5
  return readWebFileSize(filePath)
  // #endif
  return Promise.reject(new UploadError('当前平台不支持直接文件大小校验', 'unsupported'))
}

interface PerformUploadOptions {
  url: string
  filePath: string
  formData: Record<string, unknown>
  onSuccess?: (data: unknown) => void
  onError?: (error: Error) => void
  onComplete?: () => void
  onProgress?: (progress: number) => void
}

/** Shared upload boundary for both public upload hooks. */
export function performUpload(options: PerformUploadOptions) {
  let completed = false
  const complete = () => {
    if (completed) {
      return
    }
    completed = true
    options.onComplete?.()
  }
  const fail = (value: unknown) => {
    if (completed) {
      return
    }
    const error = toUploadError(value)
    try {
      if (!isUploadCancelled(error)) {
        options.onError?.(error)
      }
    }
    finally {
      complete()
    }
  }

  try {
    let requestOptions: CustomRequestOptions = {
      url: options.url,
      header: {
        // Let H5 generate the multipart boundary.
        // #ifndef H5
        'Content-Type': 'multipart/form-data',
        // #endif
      },
    }
    // #ifdef VUE3-VAPOR
    requestOptions = prepareHttpRequest(requestOptions)
    // #endif

    const task = uni.uploadFile({
      ...requestOptions,
      filePath: options.filePath,
      name: 'file',
      formData: options.formData,
      success: (result) => {
        try {
          options.onSuccess?.(parseUploadResponse(result))
        }
        catch (error) {
          fail(error)
          return
        }
        complete()
      },
      fail,
      complete,
    })
    task.onProgressUpdate((result) => {
      options.onProgress?.(result.progress)
    })
  }
  catch (error) {
    fail(error)
  }
}
