import { useOutletContext } from 'react-router';
import CheckoutModal from '../components/CheckoutModal';
import CheckoutView from '../components/CheckoutView';

export default function CheckoutPage() {
  const {
    query,
    scanRef,
    products,
    selectedProductId,
    setSelectedProductId,
    cart,
    discounts,
    checkoutOpen,
    completedSale,
    busy,
    setCheckoutOpen,
    onQuery,
    onScan,
    onAdd,
    onQty,
    onRemove,
    onClear,
    onApplyDiscount,
    onCreateAdhocDiscount,
    onStartCheckout,
    onConfirmCheckout,
  } = useOutletContext();

  return (
    <>
      <CheckoutView
        query={query}
        scanRef={scanRef}
        products={products}
        selectedProductId={selectedProductId}
        setSelectedProductId={setSelectedProductId}
        cart={cart}
        discounts={discounts}
        onQuery={onQuery}
        onScan={onScan}
        onAdd={onAdd}
        onQty={onQty}
        onRemove={onRemove}
        onClear={onClear}
        onApplyDiscount={onApplyDiscount}
        onCreateAdhocDiscount={onCreateAdhocDiscount}
        onPay={onStartCheckout}
      />
      {checkoutOpen && (
        <CheckoutModal
          cart={cart}
          busy={busy}
          onClose={() => setCheckoutOpen(false)}
          onConfirm={onConfirmCheckout}
          completedSale={completedSale}
        />
      )}
    </>
  );
}
