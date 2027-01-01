package com.solidtech.api.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import com.solidtech.api.TestDatabase;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.util.FileSystemUtils;

/**
 * STF-2 (#51): public storefront product endpoint with options, variants, stock, photos and
 * warranty.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabase.class)
class PublicProductApiTest {

    // Minimal valid 1x1 PNG bytes for ProductPhotoService uploads.
    private static final byte[] ONE_BY_ONE_PNG =
            new byte[] {
                (byte) 0x89,
                0x50,
                0x4E,
                0x47,
                0x0D,
                0x0A,
                0x1A,
                0x0A,
                0x00,
                0x00,
                0x00,
                0x0D,
                0x49,
                0x48,
                0x44,
                0x52,
                0x00,
                0x00,
                0x00,
                0x01,
                0x00,
                0x00,
                0x00,
                0x01,
                0x08,
                0x06,
                0x00,
                0x00,
                0x00,
                0x1F,
                0x15,
                (byte) 0xC4,
                (byte) 0x89,
                0x00,
                0x00,
                0x00,
                0x0A,
                0x49,
                0x44,
                0x41,
                0x54,
                0x78,
                (byte) 0x9C,
                0x63,
                0x00,
                0x01,
                0x00,
                0x00,
                0x05,
                0x00,
                0x01,
                0x0D,
                0x0A,
                0x2D,
                (byte) 0xB4,
                0x00,
                0x00,
                0x00,
                0x00,
                0x49,
                0x45,
                0x4E,
                0x44,
                (byte) 0xAE,
                0x42,
                0x60,
                (byte) 0x82
            };

    @Autowired MockMvcTester mvc;
    @Autowired JdbcClient jdbc;
    @Autowired CategoryService categoryService;
    @Autowired ProductService productService;
    @Autowired ProductPhotoService photoService;

    @Value("${solidtech.media.directory}")
    Path mediaDirectory;

    @AfterEach
    void cleanUp() throws IOException {
        jdbc.sql("delete from stock_reservations").update();
        jdbc.sql("delete from order_items").update();
        jdbc.sql("delete from orders").update();
        jdbc.sql("update products set thumbnail_image_id = null").update();
        jdbc.sql("delete from product_images").update();
        jdbc.sql("delete from variant_option_values").update();
        jdbc.sql("delete from option_values").update();
        jdbc.sql("delete from product_options").update();
        jdbc.sql("delete from product_variants").update();
        jdbc.sql("delete from products").update();
        jdbc.sql("update categories set parent_id = null").update();
        jdbc.sql("delete from categories").update();
        FileSystemUtils.deleteRecursively(mediaDirectory);
    }

    @Test
    void publicProductBySlugReturnsDetailsPhotosWarrantyAndAvailableStockWithoutCostFields() {
        CategoryService.CategoryView category = categoryService.create("Gaming Mice", null);
        ProductService.ProductDetailView created =
                productService.create(
                        "Smallwolf Mouse",
                        category.id(),
                        "2.4G wireless and USB-C.\n4000 mAh battery.",
                        180,
                        new BigDecimal("2.00"),
                        List.of(new ProductService.OptionInput("Color", List.of("Black"))),
                        List.of(
                                new ProductService.VariantInput(
                                        List.of(
                                                new ProductService.VariantOptionSelectionInput(
                                                        "Color", "Black")),
                                        new BigDecimal("29.50"))));
        long variantId = created.variants().getFirst().id();
        long colorOptionId = created.options().getFirst().id();
        long blackValueId = created.options().getFirst().values().getFirst().id();
        setStockAndCost(variantId, 5, "14.2500", true);

        ProductPhotoService.PhotoView firstPhoto =
                photoService.add(created.id(), ONE_BY_ONE_PNG, ONE_BY_ONE_PNG);
        ProductPhotoService.PhotoView secondPhoto =
                photoService.add(created.id(), ONE_BY_ONE_PNG, ONE_BY_ONE_PNG);
        photoService.setThumbnail(created.id(), secondPhoto.id());

        long orderId = insertOrder("ST-261221-0001");
        Instant now = Instant.now();
        // Active unexpired reservation (counts against available stock)
        insertReservation(orderId, variantId, 2, "active", now.plusSeconds(1200));
        // Expired, released and converted reservations (must NOT reduce available stock)
        insertReservation(orderId, variantId, 3, "active", now.minusSeconds(60));
        insertReservation(orderId, variantId, 4, "released", now.plusSeconds(1200));
        insertReservation(orderId, variantId, 5, "converted", now.plusSeconds(1200));

        var answer = mvc.get().uri("/api/v1/public/products/{slug}", created.slug()).exchange();

        assertThat(answer)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "id": %d,
                          "name": "Smallwolf Mouse",
                          "slug": "smallwolf-mouse",
                          "description": "2.4G wireless and USB-C.\\n4000 mAh battery.",
                          "warrantyDays": 180,
                          "flatDeliveryFee": "2.00",
                          "category": {
                            "id": %d,
                            "name": "Gaming Mice",
                            "slug": "gaming-mice"
                          },
                          "options": [
                            {
                              "id": %d,
                              "name": "Color",
                              "position": 0,
                              "values": [{ "id": %d, "value": "Black", "position": 0 }]
                            }
                          ],
                          "variants": [
                            {
                              "id": %d,
                              "price": "29.50",
                              "availableStock": 3,
                              "optionValues": [
                                {
                                  "optionId": %d,
                                  "optionName": "Color",
                                  "optionValueId": %d,
                                  "value": "Black"
                                }
                              ]
                            }
                          ],
                          "photos": [
                            { "id": %d, "url": "%s", "smallUrl": "%s" },
                            { "id": %d, "url": "%s", "smallUrl": "%s" }
                          ],
                          "thumbnailPhotoId": %d
                        }
                        """
                                .formatted(
                                        created.id(),
                                        category.id(),
                                        colorOptionId,
                                        blackValueId,
                                        variantId,
                                        colorOptionId,
                                        blackValueId,
                                        firstPhoto.id(),
                                        firstPhoto.url(),
                                        firstPhoto.smallUrl(),
                                        secondPhoto.id(),
                                        secondPhoto.url(),
                                        secondPhoto.smallUrl(),
                                        secondPhoto.id()));

        assertThat(answer)
                .bodyText()
                .doesNotContain("avgCost")
                .doesNotContain("avg_cost")
                .doesNotContain("cost")
                .doesNotContain("margin")
                .doesNotContain("profit")
                .doesNotContain("stockOnHand")
                .doesNotContain("isActive");
    }

    @Test
    void availableStockClampsAtZeroWhenReservationsExceedOnHand() {
        long categoryId = categoryService.create("Cables", null).id();
        ProductService.ProductDetailView created =
                createSingleVariantProduct("Braided Cable", categoryId, 7, "5.00");
        long variantId = created.variants().getFirst().id();
        setStockAndCost(variantId, 1, "2.0000", true);

        long orderId = insertOrder("ST-261221-0002");
        insertReservation(orderId, variantId, 3, "active", Instant.now().plusSeconds(1200));

        var answer = mvc.get().uri("/api/v1/public/products/{slug}", created.slug());

        assertThat(answer)
                .hasStatusOk()
                .bodyJson()
                .extractingPath("$.variants[0].availableStock")
                .isEqualTo(0);
    }

    @Test
    void unknownOrArchivedProductReturnsNotFound() {
        long categoryId = categoryService.create("Keyboards", null).id();
        ProductService.ProductDetailView archived =
                createSingleVariantProduct("Retired Board", categoryId, 30, "45.00");
        jdbc.sql("update products set is_active = false where id = :id")
                .param("id", archived.id())
                .update();

        var missingAnswer = mvc.get().uri("/api/v1/public/products/{slug}", "does-not-exist");
        assertThat(missingAnswer)
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");

        var archivedAnswer = mvc.get().uri("/api/v1/public/products/{slug}", archived.slug());
        assertThat(archivedAnswer)
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");

        ProductService.ProductDetailView inArchivedCategory =
                createSingleVariantProduct("Hidden Keyboard", categoryId, 30, "50.00");
        jdbc.sql("update categories set is_active = false where id = :id")
                .param("id", categoryId)
                .update();

        var archivedCategoryAnswer =
                mvc.get().uri("/api/v1/public/products/{slug}", inArchivedCategory.slug());
        assertThat(archivedCategoryAnswer)
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson()
                .extractingPath("$.code")
                .isEqualTo("NOT_FOUND");
    }

    @Test
    void multiOptionProductReturnsOrderedOptionsPerVariantPriceAndStockAndOmitsArchivedVariants() {
        long categoryId = categoryService.create("Cables", null).id();
        ProductService.ProductDetailView created =
                productService.create(
                        "USB-C Cable",
                        categoryId,
                        "100W braided charging cable.",
                        30,
                        null,
                        List.of(
                                new ProductService.OptionInput("Color", List.of("Black", "White")),
                                new ProductService.OptionInput("Length", List.of("1m", "2m"))),
                        List.of(
                                variantInput("Black", "1m", "5.00"),
                                variantInput("Black", "2m", "7.50"),
                                variantInput("White", "1m", "5.00"),
                                variantInput("White", "2m", "7.50")));

        // Set per-variant stock, cost, and archive one variant (White / 2m).
        long black1mId = findVariantId(created, "Black", "1m");
        long black2mId = findVariantId(created, "Black", "2m");
        long white1mId = findVariantId(created, "White", "1m");
        long white2mId = findVariantId(created, "White", "2m");
        setStockAndCost(black1mId, 10, "2.1000", true);
        setStockAndCost(black2mId, 2, "3.2000", true);
        setStockAndCost(white1mId, 0, "2.1000", true);
        setStockAndCost(white2mId, 8, "3.2000", false);

        long orderId = insertOrder("ST-261221-0003");
        insertReservation(orderId, black2mId, 1, "active", Instant.now().plusSeconds(1200));

        var answer = mvc.get().uri("/api/v1/public/products/{slug}", created.slug());

        assertThat(answer)
                .hasStatusOk()
                .bodyJson()
                .isLenientlyEqualTo(
                        """
                        {
                          "name": "USB-C Cable",
                          "warrantyDays": 30,
                          "options": [
                            {
                              "name": "Color",
                              "position": 0,
                              "values": [
                                { "value": "Black", "position": 0 },
                                { "value": "White", "position": 1 }
                              ]
                            },
                            {
                              "name": "Length",
                              "position": 1,
                              "values": [
                                { "value": "1m", "position": 0 },
                                { "value": "2m", "position": 1 }
                              ]
                            }
                          ],
                          "variants": [
                            {
                              "id": %d,
                              "price": "5.00",
                              "availableStock": 10,
                              "optionValues": [
                                { "optionName": "Color", "value": "Black" },
                                { "optionName": "Length", "value": "1m" }
                              ]
                            },
                            {
                              "id": %d,
                              "price": "7.50",
                              "availableStock": 1,
                              "optionValues": [
                                { "optionName": "Color", "value": "Black" },
                                { "optionName": "Length", "value": "2m" }
                              ]
                            },
                            {
                              "id": %d,
                              "price": "5.00",
                              "availableStock": 0,
                              "optionValues": [
                                { "optionName": "Color", "value": "White" },
                                { "optionName": "Length", "value": "1m" }
                              ]
                            }
                          ]
                        }
                        """
                                .formatted(black1mId, black2mId, white1mId));
        assertThat(answer).bodyJson().extractingPath("$.variants.length()").isEqualTo(3);
    }

    private ProductService.ProductDetailView createSingleVariantProduct(
            String name, long categoryId, int warrantyDays, String price) {
        return productService.create(
                name,
                categoryId,
                null,
                warrantyDays,
                null,
                List.of(new ProductService.OptionInput("Color", List.of("Black"))),
                List.of(
                        new ProductService.VariantInput(
                                List.of(
                                        new ProductService.VariantOptionSelectionInput(
                                                "Color", "Black")),
                                new BigDecimal(price))));
    }

    private static ProductService.VariantInput variantInput(
            String color, String length, String price) {
        return new ProductService.VariantInput(
                List.of(
                        new ProductService.VariantOptionSelectionInput("Color", color),
                        new ProductService.VariantOptionSelectionInput("Length", length)),
                new BigDecimal(price));
    }

    private static long findVariantId(
            ProductService.ProductDetailView product, String color, String length) {
        return product.variants().stream()
                .filter(v ->
                        v.optionValues().size() == 2
                                && v.optionValues().get(0).value().equals(color)
                                && v.optionValues().get(1).value().equals(length))
                .findFirst()
                .orElseThrow()
                .id();
    }

    private void setStockAndCost(long variantId, int stockOnHand, String avgCost, boolean active) {
        jdbc.sql(
                        """
                        update product_variants
                        set stock_on_hand = :stock, avg_cost = :cost, is_active = :active
                        where id = :id
                        """)
                .param("stock", stockOnHand)
                .param("cost", new BigDecimal(avgCost))
                .param("active", active)
                .param("id", variantId)
                .update();
    }

    private long insertOrder(String orderCode) {
        jdbc.sql(
                        """
                        insert into orders (order_code, channel, status, business_date, exchange_rate)
                        values (:code, 'website', 'pending', :businessDate, 4100.00)
                        """)
                .param("code", orderCode)
                .param("businessDate", LocalDate.of(2026, 12, 21))
                .update();
        return jdbc.sql("select id from orders where order_code = :code")
                .param("code", orderCode)
                .query(Long.class)
                .single();
    }

    private void insertReservation(
            long orderId, long variantId, int quantity, String status, Instant expiresAt) {
        jdbc.sql(
                        """
                        insert into order_items (order_id, variant_id, product_name, variant_label,
                                                 quantity, unit_price, line_total, unit_cost)
                        values (:orderId, :variantId, 'Mouse', 'Black', :quantity, 0, 0, 0)
                        """)
                .param("orderId", orderId)
                .param("variantId", variantId)
                .param("quantity", quantity)
                .update();
        jdbc.sql(
                        """
                        insert into stock_reservations (order_id, order_item_id, variant_id, quantity, status, expires_at)
                        values (:orderId, (select max(id) from order_items), :variantId, :quantity, :status, :expiresAt)
                        """)
                .param("orderId", orderId)
                .param("variantId", variantId)
                .param("quantity", quantity)
                .param("status", status)
                .param("expiresAt", Timestamp.from(expiresAt))
                .update();
    }
}
