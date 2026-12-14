package com.solidtech.api.catalog;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface CategoryRepository extends JpaRepository<Category, Long> {

    boolean existsBySlug(String slug);

    List<Category> findAllByOrderByNameAscIdAsc();

    List<Category> findByParentId(Long parentId);

    boolean existsByParentId(Long parentId);

    @Query(
            """
            select p.categoryId as categoryId, count(p.id) as activeCount
            from CatalogProduct p
            where p.isActive = true
            group by p.categoryId
            """)
    List<CategoryProductCount> countActiveProductsByCategory();

    @Query(
            """
            select count(p.id)
            from CatalogProduct p
            where p.isActive = true and p.categoryId in :categoryIds
            """)
    long countActiveProductsInCategories(@Param("categoryIds") Collection<Long> categoryIds);

    interface CategoryProductCount {
        Long getCategoryId();

        long getActiveCount();
    }
}
