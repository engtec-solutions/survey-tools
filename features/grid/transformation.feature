Feature: Transformation between two grids
  As a site engineer
  I want to convert coordinates between the national grid and the site grid
  So that I can set out from the drawing and position the site on the national grid

  # The site grid is turned so that a line at 36°52′11.63″ in grid A runs north in grid B. The
  # triangle 3, 4, 5 gives this rotation: cos t = 0.8 and sin t = 0.6.
  Background:
    Given these common points:
      | P1 | 1000 | 2000 | 100 | 200 |
      | P2 | 1100 | 2000 | 180 | 260 |

  Scenario: Two points give the rotation, the scale and the shifts exactly
    When the transformation is calculated
    Then the rotation from A to B is 36.869898 degrees
    And the scale from A to B is 1.0
    And the shifts from A to B are 500.0 and -2000.0
    And every residual is 0.0 mm
    And there are 0 degrees of freedom

  Scenario: Points are converted in both directions
    Given the point "Q" at 1000.0, 2100.0 is to be converted
    When the transformation is calculated
    Then "Q" is converted to 40.0, 280.0
    Given the direction is from B to A
    And the point "R" at 40.0, 280.0 is to be converted
    When the transformation is calculated
    Then "R" is converted to 1000.0, 2100.0

  Scenario: The north of the site grid has a bearing on the national grid
    When the transformation is calculated
    Then the north of B is at 36°52′11.63″ in A

  Scenario: The scale is computed when the two grids have different scales
    Given these common points:
      | P1 | 1000 | 2000 | 100 | 200    |
      | P2 | 1100 | 2000 | 100 | 300.04 |
    When the transformation is calculated
    Then the rotation from A to B is 90.0 degrees
    And the scale from A to B is 1.0004
    And the scale from A to B is 400.0 ppm

  Scenario: With the scale fixed at 1, two points show the misfit
    Given these common points:
      | P1 | 0   | 0 | 0      | 0 |
      | P2 | 100 | 0 | 100.02 | 0 |
    And the scale is fixed at 1
    When the transformation is calculated
    Then the residual of "P1" is 10.0 mm in E and 0.0 mm in N
    And the residual of "P2" is -10.0 mm in E and 0.0 mm in N
    And the RMS is 10.0 mm
    And there are 1 degrees of freedom

  Scenario: An entered scale is used as it is
    Given these common points:
      | P1 | 0   | 0 | 0      | 0 |
      | P2 | 100 | 0 | 100.02 | 0 |
    And the scale is entered as 1.0002
    When the transformation is calculated
    Then the scale from A to B is 1.0002
    And every residual is 0.0 mm

  # The corners of a square, with one corner 8 mm out. The fit shares the 8 mm between the corners.
  Scenario: Three or more points are fitted by least squares
    Given these common points:
      | A | 0   | 0   | 0       | 0   |
      | B | 100 | 0   | 100     | 0   |
      | C | 100 | 100 | 100.008 | 100 |
      | D | 0   | 100 | 0       | 100 |
    When the transformation is calculated
    Then the scale from A to B is 20.0 ppm
    And the shifts from A to B are 0.0 and 0.0
    And the residual of "C" is -4.0 mm in E and 0.0 mm in N
    And the RMS is 2.8284 mm
    And the largest residual is at "C"
    And there are 4 degrees of freedom

  Scenario: A point that is switched off has a residual but no effect
    Given these common points:
      | A | 0   | 0   | 0     | 0   |
      | B | 100 | 0   | 100   | 0   |
      | C | 100 | 100 | 100.5 | 100 |
      | D | 0   | 100 | 0     | 100 |
    When the transformation is calculated
    Then the points are not within the tolerance
    Given the point "C" is switched off
    When the transformation is calculated
    Then the scale from A to B is 1.0
    And the residual of "C" is -500.0 mm in E and 0.0 mm in N
    And the largest residual is not at "C"
    And the points are within the tolerance

  Scenario Outline: The tolerance decides which points are flagged
    Given these common points:
      | P1 | 0   | 0 | 0      | 0 |
      | P2 | 100 | 0 | 100.02 | 0 |
    And the scale is fixed at 1
    And the tolerance is <tolerance> mm
    When the transformation is calculated
    Then the points are <verdict> the tolerance

    Examples:
      | tolerance | verdict    |
      | 9.9       | not within |
      | 10.1      | within     |

  Scenario: Coordinates of the size of the national grid keep their precision
    Given these common points:
      | A | 651409.903 | 313177.270 | 1000 | 2000 |
      | B | 651409.903 | 313277.270 | 1000 | 2100 |
      | C | 651509.903 | 313277.270 | 1100 | 2100 |
    When the transformation is calculated
    Then every residual is 0.0 mm
    And the scale from A to B is 0.0 ppm

  Scenario: Easting and Northing in the wrong columns are recognised
    Given these common points:
      | A | 0   | 0   | 500 | 300 |
      | B | 100 | 0   | 500 | 400 |
      | C | 100 | 70  | 570 | 400 |
    When the transformation is calculated
    Then the axes may be exchanged
