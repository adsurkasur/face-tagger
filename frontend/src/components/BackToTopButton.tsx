import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Icon } from "./Icon";

interface BackToTopButtonProps {
  hidden?: boolean;
  elevated?: boolean;
}

export function BackToTopButton({ hidden = false, elevated = false }: BackToTopButtonProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    function onScroll() {
      setVisible(window.scrollY > 420);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <AnimatePresence>
      {visible && !hidden && (
        <motion.button
          key="back-to-top"
          type="button"
          initial={{ opacity: 0, scale: 0.8, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.8, y: 12 }}
          transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
          whileHover={{ scale: 1.07 }}
          whileTap={{ scale: 0.92 }}
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Back to top"
          data-tooltip="Back to top"
          className={`fixed right-4 md:right-6 z-30 w-10 h-10 rounded-full flex items-center justify-center shadow-lg cursor-pointer transition-[bottom] duration-200 ${
            elevated ? "bottom-36 md:bottom-20" : "bottom-24 md:bottom-6"
          }`}
          style={{
            backgroundColor: "var(--md-surface-highest)",
            color: "var(--md-primary)",
            border: "1px solid var(--md-outline-variant)",
          }}
        >
          <Icon name="arrow_upward" size={20} />
        </motion.button>
      )}
    </AnimatePresence>
  );
}
