-- CAT-4 (#44): product_images keeps where the file is stored, never a full URL; the API builds
-- the address. No rows exist yet: nothing could add photos before this story.
alter table product_images rename column url to storage_key;
