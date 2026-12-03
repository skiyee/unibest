import { onHide, onShow, onUnload } from '@dcloudio/uni-app'
import { providePagePortal, useDialog, useNotify, useToast } from '@wot-ui/x'

/** Call once in each page setup; FgPage renders the matching feedback hosts. */
export function useWotPage() {
  const portal = providePagePortal({ usePageRoot: true })
  const toast = useToast()
  const dialog = useDialog()
  const notify = useNotify()

  onShow(() => portal.setActive(true))
  onHide(() => {
    portal.setActive(false)
    toast.close()
    notify.closeNotify()
  })
  onUnload(portal.dispose)

  return { ...portal, toast, dialog, ...notify }
}
