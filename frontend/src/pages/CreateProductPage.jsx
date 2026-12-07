import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';
import { formatApiError } from '../utils/apiError';
import VariantRowsEditor, {
  emptyVariantRow,
  optionKey,
  stockedVariantRows,
  toVariantPayload,
  validateVariantRows,
} from '../components/catalog/VariantRowsEditor';
import VariantMatrixBuilder from '../components/catalog/VariantMatrixBuilder';
import ScanToAdd from '../components/catalog/ScanToAdd';

export default function CreateProductPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [productData, setProductData] = useState({
    name: '',
    style_code: '',
    category: '',
    description: '',
    is_active: true,
  });
  const [variantRows, setVariantRows] = useState([emptyVariantRow()]);
  const [imageFiles, setImageFiles] = useState([]);

  const { data: categoriesData } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiClient.get('/api/categories/'),
  });

  const categories = categoriesData?.results || (Array.isArray(categoriesData) ? categoriesData : []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!productData.name.trim()) {
      setErrorMsg('Product name is required.');
      return;
    }
    const variantError = validateVariantRows(variantRows);
    if (variantError) {
      setErrorMsg(variantError);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: productData.name.trim(),
        description: productData.description.trim(),
        is_active: productData.is_active,
        variants: stockedVariantRows(variantRows).map(toVariantPayload),
      };
      if (productData.style_code.trim()) {
        payload.style_code = productData.style_code.trim().toUpperCase();
      }
      if (productData.category) {
        payload.category = productData.category;
      }

      const createdProduct = await apiClient.post('/api/products/', payload);
      for (const file of imageFiles) {
        const body = new FormData();
        body.append('product', createdProduct.id);
        body.append('image', file);
        body.append('alt_text', file.name.replace(/\.[^.]+$/, ''));
        await apiClient.post('/api/product-images/', body);
      }
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      await queryClient.invalidateQueries({ queryKey: ['variants'] });
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      navigate(`/backend/catalog/${createdProduct.id}`);
    } catch (err) {
      setErrorMsg(formatApiError(err, 'Could not save the product. Check size, color, and quantity.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex-1 p-3 sm:p-space-lg max-w-5xl w-full mx-auto pb-24 md:pb-12 space-y-space-md">
      <nav className="flex items-center gap-1.5 font-label-sm text-label-sm text-on-surface-variant">
        <Link to="/backend/catalog" className="hover:text-primary transition-colors flex items-center gap-1">
          <span className="material-symbols-outlined text-[14px]">inventory_2</span>Catalog
        </Link>
        <span className="material-symbols-outlined text-[14px]">chevron_right</span>
        <span className="text-on-surface font-semibold">New Product Style</span>
      </nav>

      <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/30 p-space-md sm:p-space-lg">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded bg-primary flex items-center justify-center text-on-primary">
            <span className="material-symbols-outlined text-[18px]">add_shopping_cart</span>
          </div>
          <div>
            <h1 className="font-headline-lg text-headline-sm sm:text-headline-lg text-on-surface">
              Register Product Style
            </h1>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Create the style, its size/color SKUs, and initial Central Storage stock in one step. Fill quantities only for variants you have; rows with 0 stock are skipped. Matching size and color is not allowed.
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-space-md">
        {errorMsg && (
          <div className="bg-error-container text-on-error-container rounded-lg p-3 font-body-sm text-body-sm flex items-start gap-2">
            <span className="material-symbols-outlined text-[16px] mt-0.5 shrink-0">error</span>
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/30 p-space-md sm:p-space-lg space-y-space-md">
          <h2 className="font-headline-sm text-body-lg text-on-surface font-semibold border-b border-outline-variant/20 pb-2">
            1. Style Specification
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
            <div className="sm:col-span-2">
              <label className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider font-semibold block mb-1">
                Product Style Name <span className="text-error">*</span>
              </label>
              <input
                type="text"
                required
                value={productData.name}
                onChange={(e) => setProductData({ ...productData, name: e.target.value })}
                placeholder="e.g. Overland Tech Trench Coat, Wool Blend Bomber"
                className="w-full h-11 px-3 bg-surface-container-low rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-secondary shadow-sm"
              />
            </div>

            <div>
              <label className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider font-semibold block mb-1">
                Style Code (Optional)
              </label>
              <input
                type="text"
                value={productData.style_code}
                onChange={(e) => setProductData({ ...productData, style_code: e.target.value.toUpperCase() })}
                placeholder="Auto-generated e.g. OTT-4892"
                className="w-full h-10 px-3 bg-surface-container-low rounded-lg font-body-md text-body-md text-on-surface font-mono uppercase focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-secondary shadow-sm"
              />
            </div>

            <div>
              <label className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider font-semibold block mb-1">
                Category
              </label>
              <select
                value={productData.category}
                onChange={(e) => setProductData({ ...productData, category: e.target.value })}
                className="w-full h-10 px-3 bg-surface-container-low rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-secondary shadow-sm cursor-pointer"
              >
                <option value="">-- Select Category (or Uncategorized) --</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code || 'CODE'})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider font-semibold block mb-1">
                Description
              </label>
              <textarea
                rows={3}
                value={productData.description}
                onChange={(e) => setProductData({ ...productData, description: e.target.value })}
                placeholder="Fabric composition, fit characteristics, styling notes..."
                className="w-full p-3 bg-surface-container-low rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-secondary shadow-sm resize-none"
              />
            </div>

            <div className="sm:col-span-2 flex items-center justify-between p-3 bg-surface-container-low rounded-lg">
              <div>
                <span className="font-body-md font-semibold text-on-surface block text-[13px]">
                  Active in Catalog
                </span>
                <span className="font-label-sm text-[10px] text-on-surface-variant font-mono">
                  Make available across retail points of sale
                </span>
              </div>
              <input
                type="checkbox"
                checked={productData.is_active}
                onChange={(e) => setProductData({ ...productData, is_active: e.target.checked })}
                className="w-4 h-4 accent-primary cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/30 p-space-md sm:p-space-lg space-y-3">
          <h2 className="font-headline-sm text-body-lg text-on-surface font-semibold border-b border-outline-variant/20 pb-2">
            Product photos
          </h2>
          <p className="font-body-sm text-on-surface-variant">Optional now. These appear on the public shop listing.</p>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            onChange={(event) => setImageFiles(Array.from(event.target.files || []))}
            className="block w-full text-sm"
          />
          {imageFiles.length > 0 && (
            <p className="text-sm text-on-surface-variant">{imageFiles.length} photo{imageFiles.length === 1 ? '' : 's'} ready to upload after save.</p>
          )}
        </div>

        <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/30 p-space-md sm:p-space-lg space-y-space-md">
          <div className="border-b border-outline-variant/20 pb-2">
            <h2 className="font-headline-sm text-body-lg text-on-surface font-semibold">
              2. Variants and initial stock
            </h2>
            <p className="font-label-sm text-[11px] text-on-surface-variant">
              Scan an existing product label to add a size/color row, or generate a grid for new internal barcodes. Leave quantity empty or 0 for sizes/colors you do not stock.
            </p>
          </div>
          <ScanToAdd
            rows={variantRows}
            onChange={setVariantRows}
            existingKeys={variantRows.map((row) => optionKey(row.size, row.color))}
            fillFocusedBarcode
          />
          <VariantMatrixBuilder rows={variantRows} onGenerate={setVariantRows} />
          <VariantRowsEditor rows={variantRows} onChange={setVariantRows} />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <Link
            to="/backend/catalog"
            className="h-11 px-6 bg-surface-container hover:bg-surface-container-high text-on-surface font-body-md font-semibold rounded-lg transition-colors flex items-center"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={isSubmitting}
            className="h-11 px-8 bg-primary hover:bg-primary-container text-on-primary font-body-md font-semibold rounded-lg shadow-md transition-all active:scale-95 disabled:opacity-60 flex items-center gap-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">check</span>
            <span>{isSubmitting ? 'Registering Style…' : 'Create product and stock'}</span>
          </button>
        </div>
      </form>
    </main>
  );
}
