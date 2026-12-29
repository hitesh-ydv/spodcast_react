import toast from "react-hot-toast";

export const TOAST_STYLE = {
  background: "transparent",
  boxShadow: "none",
  padding: 0,
};

export const notify = {
  success: (message, opts = {}) =>
    toast.success(message, {
      duration: 2400,
      ...opts,
    }),
  error: (message, opts = {}) =>
    toast.error(message, {
      duration: 3200,
      ...opts,
    }),
  info: (message, opts = {}) =>
    toast(message, {
      duration: 2400,
      ...opts,
    }),
};
