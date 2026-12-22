        for (const pid of needsBrowserIds) {
          if (cancelled) break;
          const baseProd = productsRef.current.find((x) => x.id === pid) || currentProducts.find((x) => x.id === pid);
          if (!baseProd) continue;
          try {
            const browserTr = await translateProductInBrowser(baseProd, language);
            if (browserTr && browserTr.source_hash && browserTr.source_hash !== 'retry_pending') {
              await saveClientTranslationToServer(pid, language, browserTr);
              mergeProductTranslations(language, { [pid]: browserTr });
            }
          } catch {
            // ignore single product browser translation failures
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [language, mergeProductTranslations]);

  return (
    <StoreContext.Provider
      value={{
        loading,
        settings,
        categories,
        products,
        paymentSettings,
        shippingZones,
        reviews,
        exchangeRates,
        currency,
        setCurrency,
        language,
        setLanguage,
        detectedCountry,
        formatPrice,
        toBaseUsd,
        route,
        navigate,
        authToken,
        adminToken,
        user,
        setCustomerSession,
        setAdminSession,
        logoutCustomer,
        logoutAdmin,
        pendingAfterAuthRoute,
        setPendingAfterAuthRoute,
        requireCustomerForPurchase,
        cart,
        cartOpen,
        setCartOpen,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        clearCart,
        wishlistIds,
        toggleWishlist,
        notifications,
        refreshNotifications,
        lastCompletedOrder,
        setLastCompletedOrder,
        hasPurchasedProduct,
        markBuyerVerified,
        canShowCustomerDownload,
        isBuyerAppMode,
        refreshStore,
        upsertProductInStore,
        mergeProductBnTranslations,
        mergeProductTranslations,
        toast,
        showToast,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
}