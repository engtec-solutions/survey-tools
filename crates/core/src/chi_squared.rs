//! The chi-squared distribution, for the test of the variance factor.

/// The value that a chi-squared variable exceeds with the given probability.
///
/// `probability` is more than 0 and less than 1, and there is at least 1 degree of freedom.
pub fn critical_value(probability: f64, degrees_of_freedom: usize) -> f64 {
    let wanted = 1.0 - probability;
    let mut low = 0.0;
    let mut high = degrees_of_freedom as f64;
    while cumulative(high, degrees_of_freedom) < wanted {
        low = high;
        high *= 2.0;
    }
    // Halve the interval until the two ends are neighbouring numbers.
    loop {
        let middle = (low + high) / 2.0;
        if middle <= low || middle >= high {
            return middle;
        }
        if cumulative(middle, degrees_of_freedom) < wanted {
            low = middle;
        } else {
            high = middle;
        }
    }
}

/// Probability that a chi-squared variable is not more than x: the regularised lower incomplete
/// gamma function P(k / 2, x / 2), from its series.
fn cumulative(x: f64, degrees_of_freedom: usize) -> f64 {
    if x <= 0.0 {
        return 0.0;
    }
    let (a, z) = (degrees_of_freedom as f64 / 2.0, x / 2.0);
    let mut term = 1.0;
    let mut sum = 1.0;
    let mut n = a;
    while term > sum * f64::EPSILON / 4.0 {
        n += 1.0;
        term *= z / n;
        sum += term;
    }
    (sum.ln() + a * z.ln() - z - ln_gamma_after_half(degrees_of_freedom)).exp()
}

/// Natural logarithm of the gamma function at k / 2 + 1.
fn ln_gamma_after_half(k: usize) -> f64 {
    // gamma(1) = 1, gamma(1/2) = sqrt(pi) and gamma(x + 1) = x gamma(x)
    let (mut x, mut ln) = if k.is_multiple_of(2) {
        (1.0, 0.0)
    } else {
        (0.5, std::f64::consts::PI.ln() / 2.0)
    };
    while x < k as f64 / 2.0 + 0.75 {
        ln += f64::ln(x);
        x += 1.0;
    }
    ln
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sigma0_limit(probability: f64, degrees_of_freedom: usize) -> f64 {
        (critical_value(probability, degrees_of_freedom) / degrees_of_freedom as f64).sqrt()
    }

    /// Schofield and Breach, Engineering Surveying, 6th edition (2007), section 7.9.2.
    #[test]
    fn the_limits_of_sigma0_agree_with_the_textbook() {
        for (probability, degrees_of_freedom, printed) in [
            (0.10, 3, 1.44),
            (0.05, 3, 1.61),
            (0.02, 3, 1.81),
            (0.01, 3, 1.94),
            (0.05, 1, 1.96),
            (0.05, 5, 1.49),
            (0.05, 10, 1.35),
            (0.05, 20, 1.25),
        ] {
            let got = sigma0_limit(probability, degrees_of_freedom);
            assert!(
                (got - printed).abs() <= 0.005,
                "{probability} with {degrees_of_freedom}: {got} is not {printed}"
            );
        }
    }

    #[test]
    fn two_degrees_of_freedom_have_a_simple_formula() {
        // P(x) = 1 - exp(-x / 2)
        for probability in [0.5_f64, 0.05, 0.001] {
            let want = -2.0 * probability.ln();
            assert!((critical_value(probability, 2) - want).abs() < 1e-10);
        }
    }

    #[test]
    fn many_degrees_of_freedom_do_not_overflow() {
        // Wilson and Hilferty's approximation is close when there are many.
        let k = 1000.0_f64;
        let c = 2.0 / (9.0 * k);
        let want = k * (1.0 - c + 1.644_854 * c.sqrt()).powi(3);
        assert!((critical_value(0.05, 1000) - want).abs() < 0.05);
    }
}
