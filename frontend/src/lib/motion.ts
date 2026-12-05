export const M3_EASE = [0.2, 0, 0, 1] as const;

export const M3_SPRING = {
  type: "spring" as const,
  stiffness: 400,
  damping: 34,
  mass: 0.9,
};

export const MODAL_BACKDROP_TRANSITION = {
  duration: 0.18,
  ease: M3_EASE,
};

export const MODAL_PANEL_INITIAL = {
  opacity: 0,
  scale: 0.96,
  y: 8,
};

export const MODAL_PANEL_ANIMATE = {
  opacity: 1,
  scale: 1,
  y: 0,
};

export const MODAL_PANEL_EXIT = {
  opacity: 0,
  scale: 0.96,
  y: 8,
};

export const MODAL_PANEL_TRANSITION = {
  duration: 0.2,
  ease: M3_EASE,
};

export const BANNER_INITIAL = {
  opacity: 0,
  y: -8,
};

export const BANNER_ANIMATE = {
  opacity: 1,
  y: 0,
};

export const BANNER_EXIT = {
  opacity: 0,
  y: -8,
};
