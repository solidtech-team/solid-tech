package com.solidtech.api.catalog;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface CategoryRepository extends JpaRepository<Category, Long> {

    boolean existsBySlug(String slug);

    List<Category> findAllByOrderByNameAscIdAsc();

    List<Category> findByParentId(Long parentId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from Category c where c.id = :id")
    Optional<Category> findByIdForUpdate(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from Category c where c.parentId = :parentId order by c.id asc")
    List<Category> findByParentIdForUpdate(@Param("parentId") Long parentId);

    boolean existsByParentId(Long parentId);

    @Query(
            """
            select p.categoryId as categoryId, count(p.id) as activeCount
            from Product p
            where p.isActive = true
            group by p.categoryId
            """)
    List<CategoryProductCount> countActiveProductsByCategory();

    @Query(
            """
            select count(p.id)
            from Product p
            where p.isActive = true and p.categoryId in :categoryIds
            """)
    long countActiveProductsInCategories(@Param("categoryIds") Collection<Long> categoryIds);

    interface CategoryProductCount {
        Long getCategoryId();

        long getActiveCount();
    }
}
