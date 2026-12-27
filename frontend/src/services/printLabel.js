import i18n from '../i18n';
import { buildZpl, normalizeLabel } from '../utils/labelPrint';
import { connectQzTray, getQzPrinterName, listQzPrinters, qzPrinterStatus, sendQzZpl, setQzPrinterName } from './qzPrinter';

export class PrintLabelError extends Error {
  constructor(message, extra = {}) {
    super(message);
    this.name = 'PrintLabelError';
    this.code = extra.code || 'ZPL_SEND_FAILED';
    this.zpl = extra.zpl || '';
    this.printer = extra.printer || null;
  }
}

export const PrintLabelService = {
  getQzPrinterName,
  setQzPrinterName,
  listPrinters: listQzPrinters,
  connectQz: connectQzTray,

  async status() {
    return qzPrinterStatus();
  },

  async send(zpl) {
    const payload = String(zpl || '');
    if (!payload.trim()) {
      throw new PrintLabelError(i18n.t('barcodes.zplEmpty'), { code: 'ZPL_EMPTY' });
    }
    return sendQzZpl(payload);
  },

  build(rows) {
    const labels = (rows || []).map(normalizeLabel);
    return { labels, zpl: buildZpl(labels) };
  },

  async print(rows) {
    const { labels, zpl } = this.build(rows);
    if (!labels.length) {
      throw new PrintLabelError(i18n.t('barcodes.selectLabels'), { code: 'ZPL_EMPTY', zpl });
    }
    try {
      const printer = await this.send(zpl);
      return { method: 'qz', labels, zpl, printer };
    } catch (err) {
      throw err instanceof PrintLabelError
        ? err
        : new PrintLabelError(err?.message || i18n.t('barcodes.printFailed'), { zpl });
    }
  },
};

export default PrintLabelService;
