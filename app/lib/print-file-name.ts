// The name a printed estimate document gets when it is saved as a PDF: browsers take it from the page title, so the
// 서류 출력 tab sets the title to "현장이름_서류명" while the print dialog is open. Pure, so the tests load it directly.

const MAX_SITE_NAME = 60;

// Text that a Windows file name can hold: no \ / : * ? " < > | or control characters, single spaces.
function fileNamePart(value: unknown): string {
  return String(value ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// The site a document belongs to, as people call it: its title, else its address, else the customer's name.
export function printSiteName(site?: { title?: string; address?: string; customerName?: string }): string {
  return [site?.title, site?.address, site?.customerName].map((value) => (value || '').trim()).find(Boolean) || '';
}

// 현장이름_서류명, or the document name alone when there is no site name.
export function printFileTitle(siteName: string, documentName: string): string {
  const site = fileNamePart(siteName).slice(0, MAX_SITE_NAME).trim();
  const document = fileNamePart(documentName) || '서류';
  return site ? `${site}_${document}` : document;
}

// The document name for several printed together (여러 서류 출력): up to three by name, then "외 N건".
export function batchDocumentName(labels: readonly string[]): string {
  if (labels.length === 0) return '서류';
  if (labels.length <= 3) return labels.join('·');
  return `${labels.slice(0, 2).join('·')} 외 ${labels.length - 2}건`;
}

// Opens the print dialog with the page title set to the file name, and puts the title back once printing is done.
export function printWithFileName(title: string): void {
  const previous = document.title;
  const restore = () => {
    document.title = previous;
    window.removeEventListener('afterprint', restore);
  };
  document.title = title;
  window.addEventListener('afterprint', restore);
  window.print();
}
