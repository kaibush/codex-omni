import { toast } from "sonner";
import { copyTextToClipboard } from "@/lib/clipboard";

export async function copyFileContent(text: string) {
  if (!text) {
    toast.message("文件为空");
    return;
  }
  const copied = await copyTextToClipboard(text);
  if (copied) toast.success("已复制全部内容");
  else toast.error("复制失败");
}
