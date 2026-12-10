import { buildSlapBandGeometry, SLAP_BAND_MATERIALS, type SlapBandMesh } from './slapBandGeometry';

function geometryFromMesh(THREE: any, mesh: SlapBandMesh) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(mesh.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  return geometry;
}

/**
 * Silicone curl with the same material names as the closed wristband glTF, so the
 * existing surface bindings, band fills, and relief bump maps apply unchanged.
 */
export function createSlapBandObject(THREE: any) {
  const data = buildSlapBandGeometry();
  const group = new THREE.Group();
  group.name = 'SlapBand';
  const materials = new Map<string, any[]>();
  const parts: Array<[SlapBandMesh, string, number]> = [
    [data.outside, SLAP_BAND_MATERIALS.outside, 0.4],
    [data.inside, SLAP_BAND_MATERIALS.inside, 0.46],
    [data.body, SLAP_BAND_MATERIALS.body, 0.5],
  ];
  parts.forEach(([mesh, name, roughness]) => {
    const material = new THREE.MeshStandardMaterial({
      name,
      color: '#ececef',
      roughness,
      metalness: 0.02,
    });
    const object = new THREE.Mesh(geometryFromMesh(THREE, mesh), material);
    object.name = name;
    group.add(object);
    materials.set(name, [material]);
  });
  return { root: group, materials };
}
