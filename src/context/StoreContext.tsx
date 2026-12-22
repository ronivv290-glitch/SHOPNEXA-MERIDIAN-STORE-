          const baseProd = productsRef.current.find((x) => x.id === pid) || currentProducts.find((x) => x.id === pid);
          if (!baseProd) continue;
          try {
            const browserTr = await translateProductInBrowser(baseProd, language);
            if (browserTr) {
              saveClientTranslationToServer(pid, language, browserTr, baseProd.updated_at || '');
              mergeProductTranslations(language, { [pid]: browserTr });
            }
          } catch {
            // ignore browser translate error
          }
        }
      }
    })();
  }, [language, mergeProductTranslations]);

  const value = useMemo(
    () => ({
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
    }),
    [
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
      requireCustomerForPurchase,
      cart,
      cartOpen,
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
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
}