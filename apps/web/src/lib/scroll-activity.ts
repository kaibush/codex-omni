// A short nested log should reveal the surrounding pane's scrollbar.
function scrollOwner(target: EventTarget | null) {
  for (let node = target instanceof Element ? target : null; node; node = node.parentElement) {
    if (!(node instanceof HTMLElement) || node.classList.contains("no-scrollbar")) continue;
    const vertical = node.scrollHeight > node.clientHeight;
    const horizontal = node.scrollWidth > node.clientWidth;
    if (!vertical && !horizontal) continue;
    const style = getComputedStyle(node);
    if (
      (vertical && ["auto", "scroll"].includes(style.overflowY)) ||
      (horizontal && ["auto", "scroll"].includes(style.overflowX))
    ) {
      return node;
    }
  }
  return null;
}

export function bindScrollActivity() {
  const desktop = window.matchMedia("(hover: hover) and (pointer: fine) and (forced-colors: none)");
  let owner: HTMLElement | null = null;
  let visible: HTMLElement | null = null;
  let timer: number | undefined;

  const show = (node: HTMLElement | null, state: "ready" | "scrolling") => {
    if (node !== visible) visible?.removeAttribute("data-omni-scrollbar");
    visible = node;
    if (node && node.dataset.omniScrollbar !== state) node.dataset.omniScrollbar = state;
  };

  const select = (node: HTMLElement | null) => {
    if (node === owner && node === visible) return;
    window.clearTimeout(timer);
    owner = node;
    show(owner, "ready");
  };
  const onEnter = (event: PointerEvent | FocusEvent) => {
    if (!desktop.matches || ("pointerType" in event && event.pointerType === "touch")) return;
    select(scrollOwner(event.target));
  };
  const onLeave = (event: PointerEvent | FocusEvent) => {
    if (!event.relatedTarget) select(null);
  };
  const onScroll = (event: Event) => {
    if (!desktop.matches || !(event.target instanceof HTMLElement)) return;
    // Follow scroll chaining and keyboard input while ignoring live updates in other panes.
    if (
      owner?.isConnected &&
      !event.target.contains(owner) &&
      !event.target.matches(":hover, :focus-visible")
    )
      return;
    show(event.target, "scrolling");
    window.clearTimeout(timer);
    timer = window.setTimeout(() => show(owner?.isConnected ? owner : null, "ready"), 850);
  };

  document.addEventListener("pointerover", onEnter, true);
  document.addEventListener("pointerout", onLeave, true);
  document.addEventListener("focusin", onEnter, true);
  document.addEventListener("focusout", onLeave, true);
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  return () => {
    document.removeEventListener("pointerover", onEnter, true);
    document.removeEventListener("pointerout", onLeave, true);
    document.removeEventListener("focusin", onEnter, true);
    document.removeEventListener("focusout", onLeave, true);
    document.removeEventListener("scroll", onScroll, true);
    select(null);
  };
}
