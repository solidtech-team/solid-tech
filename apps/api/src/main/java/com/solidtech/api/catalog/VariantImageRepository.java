package com.solidtech.api.catalog;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface VariantImageRepository extends JpaRepository<VariantImage, VariantImageId> {

    List<VariantImage> findByVariantIdInOrderByVariantIdAscPositionAscImageIdAsc(
            Collection<Long> variantIds);

    @Modifying(flushAutomatically = true)
    @Query("delete from VariantImage vi where vi.variantId in :variantIds")
    void deleteByVariantIdIn(@Param("variantIds") Collection<Long> variantIds);

    @Modifying(flushAutomatically = true)
    @Query("delete from VariantImage vi where vi.imageId = :imageId")
    void deleteByImageId(@Param("imageId") Long imageId);
}
