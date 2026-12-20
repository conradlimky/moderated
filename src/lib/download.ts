/** Saves text as a file through the browser's download. */
export const downloadFile = (name: string, text: string, type: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/** Opens a link another app handles. */
export const openLink = (href: string) => {
  const a = document.createElement('a');
  a.href = href;
  document.body.appendChild(a); a.click(); a.remove();
};

/** Today as YYYY-MM-DD in local time, for file names. */
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
