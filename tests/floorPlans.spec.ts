import { floorPlanFileName, floorPlansFromGalman, floorPlansFromOnsite, matchFloorPlan, parseSqftRange } from '@/lib/galman/floorPlans'

const onsite = `
<div class="floor_plan">
  <p class="floor_plan_name">Studio Upg Medium STUPM</p>
  <p class="floor_plan_size">Studio w/ bath, 421 Sq. Ft.</p>
</div>
<div class="floor_plan">
  <p class="floor_plan_name">2Bed Luxury Up Small</p>
  <p class="floor_plan_size">2 bed, 1 bath, 768 Sq. Ft.</p>
</div>
<div class="floor_plan">
  <p class="floor_plan_name">2 Bedroom Upg Medium</p>
  <p class="floor_plan_size">2 bed, 1 bath, 825 Sq. Ft.</p>
  <a class="floor_plan_image" href="https://www.rentaladdress.com/properties/4238/floor_plan_photos/38965/width_800/fp2bra.jpg"><img src="https://www.rentaladdress.com/properties/4238/floor_plan_photos/38965/width_100/fp2bra.jpg" /></a>
</div>
`

const galman = `
<div class="jet-listing-grid__item">
  <h3>Studio</h3>
  <span class="elementor-icon-list-text">0 Bed</span>
  <span class="elementor-icon-list-text">1 Bath</span>
  <span class="elementor-icon-list-text">421-440 sq ft</span>
  <img src="https://galmangroup.com/wp-content/uploads/2026/01/montgomerycourt-fpstudioA.jpg" width="400" />
</div>
<div class="jet-listing-grid__item">
  <h3>1 Bedroom</h3>
  <span class="elementor-icon-list-text">1 Bed</span>
  <span class="elementor-icon-list-text">1 Bath</span>
  <span class="elementor-icon-list-text">539660 sq ft</span>
  <img src="https://galmangroup.com/wp-content/uploads/2026/01/montgomerycourt-fp1brA.jpg" width="400" />
</div>
<div class="jet-listing-grid__item">
  <h3>2 Bedroom</h3>
  <span class="elementor-icon-list-text">2 Bed</span>
  <span class="elementor-icon-list-text">1 Bath</span>
  <span class="elementor-icon-list-text">8251065 sq ft</span>
  <img src="https://galmangroup.com/wp-content/uploads/2026/01/montgomerycourt-fp2brA.jpg" width="400" />
</div>
<div class="jet-listing-grid__item">
  <h3>1 Bedroom Den</h3>
  <span class="elementor-icon-list-text">1 Bed</span>
  <span class="elementor-icon-list-text">1 Bath</span>
  <span class="elementor-icon-list-text">1300 sq ft</span>
  <img alt="Floor Plan Coming Soon" src="https://galmangroup.com/wp-content/uploads/2026/03/floor-plan-coming-soon.jpg" width="711" />
</div>
<div class="jet-listing-grid__item">
  <h3>1 Bedroom 1.5 Bath</h3>
  <span class="elementor-icon-list-text">1 Bed</span>
  <span class="elementor-icon-list-text">1.5 Bath</span>
  <span class="elementor-icon-list-text">810 sq ft</span>
  <img src="https://galmangroup.com/wp-content/uploads/2026/01/one-and-a-half.jpg" width="800" />
</div>
`

describe('floor plans', () => {
  const onsitePlans = floorPlansFromOnsite(onsite)
  const galmanPlans = floorPlansFromGalman(galman)

  it('reads an exact On-Site drawing and a Galman size range', () => {
    expect(parseSqftRange('539660 sq ft')).toEqual([539, 660])
    expect(parseSqftRange('8251065 sq ft')).toEqual([825, 1065])
    expect(onsitePlans.map((plan) => plan.sqftMin)).toEqual([825])
    expect(galmanPlans.map((plan) => [plan.beds, plan.baths, plan.sqftMin, plan.sqftMax])).toEqual([
      [0, 1, 421, 440],
      [1, 1, 539, 660],
      [2, 1, 825, 1065],
      [1, 1.5, 810, 810],
    ])
  })

  it('matches beds, baths, and square feet, and skips a different size', () => {
    expect(matchFloorPlan({ unit: 'A', beds: 2, baths: 1, sqft: 825 }, onsitePlans, galmanPlans)?.imageUrl).toContain('fp2bra.jpg')
    expect(matchFloorPlan({ unit: 'B', beds: 0, baths: 1, sqft: 421 }, onsitePlans, galmanPlans)?.imageUrl).toContain('fpstudioA.jpg')
    expect(matchFloorPlan({ unit: 'C', beds: 1, baths: 1, sqft: 660 }, onsitePlans, galmanPlans)?.imageUrl).toContain('fp1brA.jpg')
    expect(matchFloorPlan({ unit: 'D', beds: 2, baths: 1, sqft: 768 }, onsitePlans, galmanPlans)).toBeNull()
    expect(matchFloorPlan({ unit: 'E', beds: 1, baths: 1, sqft: 1300 }, onsitePlans, galmanPlans)).toBeNull()
    expect(matchFloorPlan({ unit: 'F', beds: 1, baths: 1.5, sqft: 810 }, onsitePlans, galmanPlans)?.imageUrl).toContain('one-and-a-half.jpg')
    expect(
      matchFloorPlan(
        { unit: 'G', beds: 2, baths: 1, sqft: 760 },
        [
          {
            name: '2Bed/1Bath',
            beds: 2,
            baths: 1,
            sqftMin: 760,
            sqftMax: 760,
            imageUrl: 'https://www.rentaladdress.com/properties/4228/floor_plan_photos/39005/width_800/fp1brb_2.jpg',
          },
        ],
        galmanPlans
      )
    ).toBeNull()
    expect(matchFloorPlan({ unit: 'H', beds: 2, baths: 1, sqft: 900 }, onsitePlans, [
      ...galmanPlans,
      {
        name: '2 Bedroom',
        beds: 2,
        baths: 1,
        sqftMin: 900,
        sqftMax: 1100,
        imageUrl: 'https://galmangroup.com/wp-content/uploads/2026/01/green-valley-2bdrm-1bth-900sqft.jpg',
      },
    ])?.imageUrl).toContain('2bdrm')
    expect(floorPlanFileName({ unit: 'D-22', beds: 2, baths: 1, sqft: 768 }, 'https://example.com/plan.jpg')).toBe(
      'floor-plan-D-22-2bed-1bath-768sqft.jpg'
    )
  })
})
