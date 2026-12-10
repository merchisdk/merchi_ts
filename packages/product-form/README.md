# Merchi Product Form

[![npm version](https://img.shields.io/npm/v/@merchi/product-form.svg)](https://www.npmjs.com/package/@merchi/product-form)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

A React component library for rendering customizable e-commerce product forms for Merchi products. This package provides a seamless integration for Next.js applications, allowing for interactive product forms with various customization options.

## Features

- Interactive product form with real-time price calculations
- Customizable styling through extensive class name props
- Support for product variations, groups, and options
- File upload capability for product customizations
- Cart and quote request functionality
- Responsive design suitable for all devices

## Table of Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [Usage Example](#usage-example)
- [Component Props](#component-props)
- [CSS Class Props](#css-class-props)
- [Styling](#styling)
- [Advanced Usage](#advanced-usage)
- [Contributing](#contributing)
- [License](#license)

## Installation

```bash
# Using npm
npm install @merchi/product-form

# Using yarn
yarn add @merchi/product-form
```

## Quick Start

```jsx
import MerchiProductForm from '@merchi/product-form';

function ProductPage({ product }) {
  return (
    <MerchiProductForm
      initProduct={product}
      onBuyNow={(job) => console.log(job)}
      onGetQuote={(job) => console.log(job)}
    />
  );
}
```

## Usage Example

Here's a complete example of how to use the `MerchiProductForm` component in a Next.js page:

```jsx
import MerchiProductForm from '@merchi/product-form';
import { notFound } from 'next/navigation';

export async function fetchProduct(id) {
  const url = `https://api.merchi.co/v6/products/${id}/`;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }
    const responseJson = await response.json();
    return responseJson.product;
  } catch (e) {
    throw new Error(e);
  }
}

export default async function Page({ params: { id } }) {
  const initProduct = await fetchProduct(id);
  if (!initProduct) return notFound();
  
  const onBuyNow = (job) => {
    // Handle buy now action
    console.log('Buy now job:', job);
  };
  
  const onGetQuote = (job) => {
    // Handle quote request
    console.log('Quote request job:', job);
  };
  
  return (
    <div className="product-container">
      <MerchiProductForm
        initProduct={initProduct}
        onBuyNow={onBuyNow}
        onGetQuote={onGetQuote}
        showCurrency={true}
      />
    </div>
  );
}
```

## Component Props

The `MerchiProductForm` component accepts the following props:

| Name | Type | Default | Description |
|------|------|---------|-------------|
| `apiUrl` | `string?` | `'https://api.merchi.co/v6/'` | The Merchi API endpoint URL |
| `initProduct` | `Product` | *required* | The Merchi product object to use for the form |
| `allowAddToCart` | `boolean?` | `false` | Controls if the add to cart button is shown |
| `btnNameAddToCart` | `string?` | `"Add to Cart"` | The text on the add to cart button |
| `currentUser` | `User?` | `undefined` | A Merchi client object to be used as the form's client |
| `draftApproveCallback` | `(job) => Promise<void> \| null` | `null` | Async callback function that is triggered when drafts are approved |
| `hideTitle` | `boolean?` | `false` | Hide the product title |
| `hideCost` | `boolean?` | `false` | Hide the cost (useful for quote requests) |
| `hideCountry` | `boolean?` | `false` | Hide the country flag |
| `hideCalculatedPrice` | `boolean?` | `false` | Hide calculated price (useful for quote requests) |
| `hideDomainName` | `boolean?` | `false` | Hide product domain |
| `hideQuantityField` | `boolean?` | `false` | Hide the quantity field |
| `hideRequestQuotationButton` | `boolean?` | `false` | Hide request quote button |
| `hidePaymentUpfrontButton` | `boolean?` | `false` | Hide buy now button |
| `isCartItem` | `boolean?` | `false` | Used if the product form is being used in cart item context |
| `initJob` | `job | cartItem` | `undefined` | The Merchi job or cartItem to be used for the form |
| `onAddToCart` | `(job) => void?` | `undefined` | Callback function for the add to cart button |
| `onBuyNow` | `(job) => void?` | `undefined` | Callback function for the buy now button |
| `onGetQuote` | `(job) => void?` | `undefined` | Callback function for the get quote button |
| `onSubmit` | `(job) => void?` | `undefined` | Callback function that returns the latest job data |
| `productFormId` | `string?` | `undefined` | Optional ID to be applied to the product form |
| `showCurrency` | `boolean?` | `false` | Show the currency symbol |
| `showCurrencyCode` | `boolean?` | `false` | Show the currency code |
| `showFeatureDeadline` | `boolean?` | `false` | Will display a countdown timer |
| `showGroupBuyStatus` | `boolean?` | `false` | Will show the group buy status bar |
| `showPriceMatrix` | `boolean?` | `true` | Fetch pricing-rules for `ProductPriceMatrix`. The default form does not render the table — place it yourself |
| `showUnitPrice` | `boolean?` | `false` | Show the unit price to the user |

## CSS Class Props

The component provides extensive CSS class customization options:

| Name | Type | Default | Description |
|------|------|---------|-------------|
| `classNameAlertSellerEditable` | `string?` | `'alert alert-light'` | Class for the seller editable alert element |
| `classNameButtonSubmit` | `string?` | `'btn btn-primary w-100 merchi-embed-form_button-submit'` | Class for the Submit button element |
| `classNameButtonGroupAdd` | `string?` | `'btn btn-white'` | Class for the add group button element |
| `classNameButtonGroupRemove` | `string?` | `'btn btn-danger'` | Class for the delete group button element |
| `classNameButtonsSubmitContainer` | `string?` | `'merchi-product-buttons-submit-container'` | Class for the container of the submit buttons |
| `classNameButtonApproveDrafts` | `string?` | `'btn btn-success'` | Class for the approve drafts button element |
| `classNameButtonCloseDrafts` | `string?` | `'btn btn-secondary'` | Class for the close drafts button element |
| `classNameFileUploadContainer` | `string?` | `'merchi-input-file-container'` | Class for the input file container |
| `classNameFileUpload` | `string?` | `'merchi-embed-form_dropzone'` | Class for the dropzone container |
| `classNameFilePreviewContainer` | `string?` | `'uploaded-variation-file'` | Class for the file variation upload element |
| `classNameFileUploadTextContainer` | `string?` | `'merchi-embed-form_dropzone-text-container'` | Class for the dropzone text element |
| `classNameFilePreviewIconWrapper` | `string?` | `'uploaded-variation-file-icon-wrapper'` | Class for the upload variation icon wrapper |
| `classNameFileUploadButton` | `string?` | `'btn btn-sm btn-link ml-auto'` | Class for the file upload button element |
| `classNameFileUploadIcon` | `string?` | `'merchi-embed-form_dropzone-icon'` | Class for the form dropzone icon element |
| `classNameFileUploadIconSecond` | `string?` | `'merchi-embed-form_dropzone-icon-plus'` | Class for the form dropzone plus icon element |
| `classNameFileUploadIconContainer` | `string?` | `'merchi-embed-form_dropzone-icon-container'` | Class for the form dropzone icon container |
| `classNameFileListItem` | `string?` | `'list-group-item no-z-index-hover'` | Class for file list item element |
| `classNameFileButtonDownload` | `string?` | `'btn btn-sm btn-secondary'` | Class for the file download button element |
| `classNameFileButtonDelete` | `string?` | `'btn btn-sm btn-danger ml-2'` | Class for the file delete button element |
| `classNameFileListItemContainer` | `string?` | `'list-group'` | Class for the file item list |
| `classNameGroupsContainer` | `string?` | `'merchi-embed-form_product-group-container'` | Class for the product variation group container |
| `classNameGroupPriceContainer` | `string?` | `'merchi-embed-form_product-group-total-cost'` | Class for the variation group total cost |
| `classNameInput` | `string?` | `'form-control'` | Class for form inputs |
| `classNameInventoryStatus` | `string?` | `'flex-fill'` | Class for the inventory status element |
| `classNameInputContainer` | `string?` | `'merchi-embed-form_product-group-input-qty-container'` | Class for the input container |
| `classNameOptionContainer` | `string?` | `'merchi-embed-form_checkbox_radio-item'` | Class for the radio/checkbox container |
| `classNameOptionInput` | `string?` | `'merchi-embed-form_checkbox_radio-input'` | Class for the radio input |
| `classNameOptionLabel` | `string?` | `'merchi-embed-form_checkbox_radio-label'` | Class for the radio label |
| `classNameOptionSuper` | `string?` | `'merchi-embed-form_checkbox_radio-super'` | Class for the checkbox radio super |
| `classNameOptionsCheckboxRadioContainer` | `string?` | `''` | Class for the option checkbox/radio container |
| `classNameOptionImage` | `string?` | `'merchi-embed-form_image-select-option-item-img'` | Class for the variation image select element |
| `classNameOptionImageContainer` | `string?` | `'merchi-embed-form_image-select-option-item-container'` | Class for the variation image container element |
| `classNameOptionColour` | `string?` | `'merchi-embed-form_color-select-option'` | Class for the variation colour element |
| `classNameOptionColourContainer` | `string?` | `'merchi-embed-form_color-select-item'` | Class for the variation colour container element |
| `classNameProductTitle` | `string?` | `'merchi-product-title'` | Class for the product title element |
| `classNameProductOriginTitle` | `string?` | `'merchi-product-origin-title'` | Class for the product origin title element |
| `classNameProductTotalContainer` | `string?` | `'merchi-embed-form_summary-product-cost-container'` | Class for the product total cost container element |
| `classNameProductTotal` | `string?` | `'merchi-embed-form_summary-product-cost'` | Class for the product total cost element |
| `classNameQuantityLabelContainer` | `string?` | `'merchi-embed-form_quantity-label-container'` | Class for the product quantity label element |
| `classNameUnitPrice` | `string?` | `undefined` | Class for the unit price element |
| `classNamePriceMatrix` | `string?` | `'merchi-price-matrix'` | Class for the bulk price table container |

## Styling

The component provides extensive customization options through class name props. Here are some of the most commonly used styling props:

```jsx
<MerchiProductForm
  initProduct={product}
  classNameButtonSubmit="custom-submit-button"
  classNameInput="custom-input"
  classNameProductTitle="custom-product-title"
  classNameProductTotal="custom-product-total"
/>
```

## Advanced Usage

### Bulk price table

`PriceMatrix` is a standalone table. It does not need the product form — pass a product, pricing-rules bundle, or a precomputed matrix:

```jsx
import { PriceMatrix } from '@merchi/product-form';

<PriceMatrix
  product={product}
  quantity={120}
  onSelectBand={(qty) => setQuantity(qty)}
/>
```

`ProductPriceMatrix` is the form-connected wrapper (live selections, click-to-set quantity). It is **not** included on the default `MerchiProductForm` — place it where you want inside `MerchiProductFormProvider`:

```jsx
import {
  MerchiProductFormProvider,
  ProductPriceMatrix,
  ProductTotalCost,
} from '@merchi/product-form';

<MerchiProductFormProvider initProduct={product}>
  {/* your fields */}
  <ProductPriceMatrix />
  <ProductTotalCost />
</MerchiProductFormProvider>
```

Pass `showPriceMatrix={false}` to hide a placed `ProductPriceMatrix`.

### Working with Product Variations

```jsx
<MerchiProductForm
  initProduct={product}
  classNameGroupsContainer="custom-groups-container"
  classNameOptionContainer="custom-option-container"
  onBuyNow={handleBuyNow}
/>
```

### Handling File Uploads

```jsx
<MerchiProductForm
  initProduct={product}
  classNameFileUploadContainer="custom-file-upload"
  classNameFilePreviewContainer="custom-file-preview"
  onGetQuote={handleQuoteRequest}
/>
```

## Engraved image knockout (preview)

For engraved products, uploaded logos can render as a cut-through mask filled with a linked colour field (the same pattern as `text_fill` for message text). Products without an `image_fill` binding keep the previous full-colour image behaviour.

Add bindings on each draft template's `customisationMap`:

```json
{
  "fieldBindings": [
    {
      "fieldId": 419181,
      "role": "image_fill",
      "targetFieldId": 123456,
      "knockout": {
        "whiteThreshold": 248,
        "engravedDepth": false
      }
    },
    {
      "fieldId": 419181,
      "role": "text_fill",
      "targetFieldId": 419066,
      "editor": { "allowTextColour": false },
      "knockout": { "engravedDepth": false }
    }
  ],
  "knockoutDefaults": {
    "whiteThreshold": 248
  }
}
```

- `fieldId` on an `image_fill` row is the **colour source** variation (for example Inside color). `targetFieldId` is the **file upload** field that receives the mask.
- Alternatively, bind the upload field directly: `{ "fieldId": <uploadFieldId>, "role": "image_fill", "targetFieldId": <colourFieldId> }`.
- `whiteThreshold` (0-255, default 248): pixels at or above this value are treated as transparent when the file has no alpha (JPG or solid white background).
- `engravedDepth`: when true (or when `relief` is `deboss` or `emboss`), knockout text and logos are drawn with a real recess or raise. Off by default. Flat products are unchanged.
- `relief`: `deboss` (default when `engravedDepth` is true) or `emboss`. Deboss lights from the top-left: shadow on the top-left inner wall, light on the bottom-right inner wall, a thin lip highlight just outside the top-left, and soft occlusion around the glyph (stronger on the bottom-right). Emboss flips the inner walls and puts the contact shadow outside the bottom-right. The shading is baked into the colour texture, on the band side of the edge as well as inside the glyph, so it stays visible on black ink and on multi-colour stripes.

Relief depth is also configurable. Set these on a binding's `knockout` object or on `knockoutDefaults`. Binding values win. They apply only when relief is on.

| Option | Default | Meaning |
| --- | --- | --- |
| `bumpScale` | 8 | 3D bump map strength. The previous hard-coded value was 0.028, which was invisible. |
| `bumpBlur` | 3.5 | Soft-ramp radius in bump-texture pixels. 0 keeps a hard height step. |
| `reliefDepth` | 84 | Peak height deviation from flat (128) in the bump map. Clamped to 0-127. |
| `rimWidth` | 12 | Bevel width in pixels at a 600px reference. On a short text line it is capped to about 5.5px so letter centres keep their ink. 3D textures widen it again when the artwork is shrunk. |
| `rimShadow` | 0.7 | Inner-wall shadow strength. |
| `rimHighlight` | 0.92 | Lit inner wall and outer lip strength. |
| `bevelStrength` | 1 | Multiplier on the baked bevel. 0 turns the baked pass off. |
| `textureMaxEdge` | 2048 | Longest edge of the 3D print texture for relief products. Clamped to 4096, and the texture is also kept within about 4 million pixels. Products without relief stay at 1024. |

The face colour does not change to fake depth. Picked ink stays the picked ink, and `keepImageColours` logos keep their original pixels (the old 0.82 face darken is skipped for those logos). Depth comes from the rim, the lip, the occlusion, and the bump map.

```json
{
  "knockoutDefaults": {
    "whiteThreshold": 248,
    "engravedDepth": true,
    "relief": "deboss",
    "bumpScale": 8,
    "bumpBlur": 3.5,
    "rimWidth": 12,
    "textureMaxEdge": 2048
  }
}
```

Patch templates through the Merchi API on product draft templates (`customisationMap.fieldBindings`).

## 3D preview models

A new product shape is a glTF uploaded on the product's preview model. The designer does not contain a shape for each product, so adding a slap band, a keyring, or any other form does not need a code release.

Name the materials `Body`, `Print_outside`, and `Print_inside`, and bind those surfaces to the Outside and Inside draft templates the same way the silicone wristbands do. Model in meters. Point the outside face toward +Z and the width toward +Y. The camera looks from the front. When the pane is too tall for that distance, it moves back until every point of the mesh is in frame. A model that already fits, including the closed wristband, keeps the same camera. Give `Body` length-wise UVs that match `Print_outside` so a segmented or swirl fill continues across the rim. Orbit the preview to see the inside.

UV each print face so its template reads correctly when that face is toward you: left of the artwork on the left, top on the top.

Print UVs that wrap around the model, like the closed wristband, keep the current fill: the inside pattern is turned to meet the outside, and a `Body` mesh with no usable UVs gets a cylindrical unwrap. An untextured print face on that kind of model keeps the material from the file. Every other model is painted from the UVs in the file. The inside band color is mirrored so it lines up with the outside, and the message itself is not mirrored. If one face is a single color and the other has a segmented or swirl fill, the body and the plain face use that fill, so the color continues around the rim. A print face with no selected template, such as the inside when Inside message is off, shows the outside band color.

`packages/product-form/scripts/build-slap-band-glb.ts` writes a laid-out silicone slap band (216 x 26 x 3.2 mm, rounded ends, a slight bow) with those material names. Upload that file as the product preview model. Nothing in the form selects it by product id.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

---

For detailed information about all available props, please refer to the TypeScript definitions in the source code.
