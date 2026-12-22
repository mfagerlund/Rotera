import type { CornerEdges } from '../CornerEdges'
import { ImagePoint } from '../ImagePoint'
import { WorldPoint } from '../../world-point/WorldPoint'
import { Viewpoint } from '../../viewpoint/Viewpoint'
import { SerializationContext } from '../../serialization/SerializationContext'

describe('ImagePoint Serialization', () => {
  let context: SerializationContext
  let worldPoint: WorldPoint
  let viewpoint: Viewpoint

  beforeEach(() => {
    context = new SerializationContext()
    worldPoint = WorldPoint.create('P1', { lockedXyz: [1, 2, 3] })
    viewpoint = Viewpoint.create('IMG_001', 'img.jpg', 'url', 1920, 1080)

    context.registerEntity(worldPoint)
    context.registerEntity(viewpoint)
  })

  test('serializes image point', () => {
    const ip = ImagePoint.create(worldPoint, viewpoint, 500, 600)

    const dto = ip.serialize(context)

    expect(dto.worldPointId).toBe(context.getEntityId(worldPoint))
    expect(dto.viewpointId).toBe(context.getEntityId(viewpoint))
    expect(dto.u).toBe(500)
    expect(dto.v).toBe(600)
  })

  test('throws if dependencies not registered', () => {
    const orphanPoint = WorldPoint.create('P2', { lockedXyz: [0, 0, 0] })
    const ip = ImagePoint.create(orphanPoint, viewpoint, 100, 200)

    expect(() => ip.serialize(context)).toThrow('dependencies must be serialized first')
  })

  test('round-trip preserves data and relationships', () => {
    const original = ImagePoint.create(worldPoint, viewpoint, 100, 200, {
      confidence: 0.8
    })

    const dto = original.serialize(context)

    const deserialized = ImagePoint.deserialize(dto, context)

    expect(deserialized.worldPoint).toBe(worldPoint)
    expect(deserialized.viewpoint).toBe(viewpoint)
    expect(deserialized.u).toBe(100)
    expect(deserialized.v).toBe(200)
    expect(deserialized.confidence).toBe(0.8)
  })

  test('deserialize establishes bidirectional relationships', () => {
    const original = ImagePoint.create(worldPoint, viewpoint, 100, 200)
    const dto = original.serialize(context)

    worldPoint.imagePoints.clear()
    viewpoint.imagePoints.clear()

    const deserialized = ImagePoint.deserialize(dto, context)

    expect(worldPoint.imagePoints.has(deserialized)).toBe(true)
    expect(viewpoint.imagePoints.has(deserialized)).toBe(true)
  })

  test('the edges a corner was inferred from survive a round trip and a manual move drops them', () => {
    const edges: CornerEdges = [
      { from: { u: 10, v: 20.25 }, to: { u: 60, v: 21.5 } },
      { from: { u: 5, v: 30 }, to: { u: 6.125, v: 90 } }
    ]
    const original = ImagePoint.create(worldPoint, viewpoint, 100, 200)
    expect(original.serialize(context).cornerEdges).toBeUndefined()

    original.setPosition(4.5, 19.75, edges)
    const deserialized = ImagePoint.deserialize(JSON.parse(JSON.stringify(original.serialize(context))), context)
    expect(deserialized.cornerEdges).toEqual(edges)
    expect([deserialized.u, deserialized.v]).toEqual([4.5, 19.75])

    deserialized.setPosition(7, 8)
    expect(deserialized.cornerEdges).toBeUndefined()
  })
})
